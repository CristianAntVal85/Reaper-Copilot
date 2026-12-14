-- Reaper Copilot bridge. Runs inside Reaper (ReaScript) and serves a closed list of methods.
-- IPC by files under <repo>/.copilot/reaper-ipc: the client writes inbox/<id>.json, the bridge
-- answers outbox/<id>.json (both written as .tmp and renamed). See section 8.2 of the master document.
-- Keep the logic here minimal: validate, execute, check. Everything else lives in TypeScript.

local PROTOCOL = 7
local SEP = package.config:sub(1, 1)
local HEARTBEAT_EVERY = 0.5
local LOCK_MAX_AGE = 3

-- paths -------------------------------------------------------------------
local script = debug.getinfo(1, "S").source:sub(2)
local function parent(p) return p:match("^(.*)[/\\][^/\\]+$") or p end
-- <repo>/reaper/bridge/bridge.lua -> <repo>
local repo = parent(parent(parent(script)))
local IPC = repo .. SEP .. ".copilot" .. SEP .. "reaper-ipc"
local INBOX = IPC .. SEP .. "inbox"
local OUTBOX = IPC .. SEP .. "outbox"
local HEARTBEAT = IPC .. SEP .. "heartbeat.json"
-- The bridge defends itself: it only touches paths under <repo>/workspace, whatever the server sends.
local WORKSPACE = repo .. SEP .. "workspace"

reaper.RecursiveCreateDirectory(INBOX, 0)
reaper.RecursiveCreateDirectory(OUTBOX, 0)

-- JSON --------------------------------------------------------------------
local ARRAY = {}
local NULL = setmetatable({}, { __tostring = function() return "null" end })
local function array() return setmetatable({}, ARRAY) end

local ESCAPES = { ['"'] = '\\"', ["\\"] = "\\\\", ["\n"] = "\\n", ["\r"] = "\\r", ["\t"] = "\\t" }

local function encode(v)
  local t = type(v)
  if v == NULL or t == "nil" then return "null" end
  if t == "boolean" then return tostring(v) end
  if t == "number" then
    if v ~= v or v == math.huge or v == -math.huge then return "null" end
    if math.type(v) == "integer" then return tostring(v) end
    return string.format("%.17g", v)
  end
  if t == "string" then
    return '"' .. v:gsub('[%c"\\]', function(c)
      return ESCAPES[c] or string.format("\\u%04x", c:byte())
    end) .. '"'
  end
  if t == "table" then
    local out = {}
    if getmetatable(v) == ARRAY then
      for i = 1, #v do out[i] = encode(v[i]) end
      return "[" .. table.concat(out, ",") .. "]"
    end
    for k, x in pairs(v) do out[#out + 1] = encode(tostring(k)) .. ":" .. encode(x) end
    return "{" .. table.concat(out, ",") .. "}"
  end
  return "null"
end

local function decode(s)
  local i = 1
  local function skip() i = s:find("%S", i) or (#s + 1) end
  local value
  local function str()
    local out = {}
    i = i + 1
    while true do
      local c = s:sub(i, i)
      if c == "" then error("unterminated string") end
      if c ~= '"' and c ~= "\\" then
        local stop = s:find('["\\]', i) or (#s + 1)
        out[#out + 1] = s:sub(i, stop - 1)
        i = stop
      elseif c == '"' then i = i + 1; break
      elseif c == "\\" then
        local n = s:sub(i + 1, i + 1)
        if n == "u" then
          local code = tonumber(s:sub(i + 2, i + 5), 16)
          if not code then error("bad unicode escape") end
          -- Surrogate pairs: combine \uD8xx\uDCxx into one code point.
          if code >= 0xD800 and code <= 0xDBFF and s:sub(i + 6, i + 7) == "\\u" then
            local low = tonumber(s:sub(i + 8, i + 11), 16)
            if low and low >= 0xDC00 and low <= 0xDFFF then
              code = 0x10000 + (code - 0xD800) * 0x400 + (low - 0xDC00)
              i = i + 6
            end
          end
          out[#out + 1] = utf8.char(code)
          i = i + 6
        else
          local map = { n = "\n", t = "\t", r = "\r", b = "\b", f = "\f" }
          out[#out + 1] = map[n] or n
          i = i + 2
        end
      end
    end
    return table.concat(out)
  end
  function value()
    skip()
    local c = s:sub(i, i)
    if c == "{" then
      local o = {}
      i = i + 1; skip()
      if s:sub(i, i) == "}" then i = i + 1; return o end
      while true do
        skip()
        if s:sub(i, i) ~= '"' then error("expected key") end
        local k = str(); skip()
        if s:sub(i, i) ~= ":" then error("expected :") end
        i = i + 1
        o[k] = value(); skip()
        local d = s:sub(i, i); i = i + 1
        if d == "}" then return o elseif d ~= "," then error("expected , or }") end
      end
    elseif c == "[" then
      local o = array()
      i = i + 1; skip()
      if s:sub(i, i) == "]" then i = i + 1; return o end
      while true do
        o[#o + 1] = value(); skip()
        local d = s:sub(i, i); i = i + 1
        if d == "]" then return o elseif d ~= "," then error("expected , or ]") end
      end
    elseif c == '"' then return str()
    elseif s:sub(i, i + 3) == "true" then i = i + 4; return true
    elseif s:sub(i, i + 4) == "false" then i = i + 5; return false
    elseif s:sub(i, i + 3) == "null" then i = i + 4; return NULL
    else
      local n = s:match("^-?%d+%.?%d*[eE]?[+-]?%d*", i)
      if not n or n == "" then error("bad json at " .. i) end
      i = i + #n
      return tonumber(n)
    end
  end
  local result = value()
  skip()
  if i <= #s then error("trailing characters") end
  return result
end

-- files -------------------------------------------------------------------
local function read_file(path)
  local f = io.open(path, "rb")
  if not f then return nil end
  local data = f:read("a")
  f:close()
  return data
end

-- Write to <path>.tmp and rename (os.rename does not overwrite on Windows, so remove first).
local function write_atomic(path, data)
  local tmp = path .. ".tmp"
  local f = io.open(tmp, "wb")
  if not f then return false end
  f:write(data)
  f:close()
  os.remove(path)
  return os.rename(tmp, path) and true or false
end

-- Errors ------------------------------------------------------------------
local CODES = {
  bad_request = true, unknown_method = true, invalid_params = true, file_not_found = true,
  item_not_found = true, item_not_audio = true, track_not_found = true, fx_not_found = true, param_not_found = true,
  out_of_range = true, output_exists = true, media_offline = true, render_failed = true,
  nothing_to_undo = true, regions_exist = true, internal = true, fx_not_allowed = true, path_outside_workspace = true,
}

local function fail(code, message)
  error({ code = code, message = message or code }, 0)
end

-- Heartbeat and lock ------------------------------------------------------
local instance = reaper.genGuid("")
local state = "idle"
local last_beat = 0

local function write_heartbeat()
  -- Overwritten in place: the client only looks at its mtime and, if stale, at `state`.
  local f = io.open(HEARTBEAT, "wb")
  if not f then return end
  f:write(encode({ state = state, instance = instance, time = os.time() }))
  f:close()
end

local function another_instance_alive()
  local raw = read_file(HEARTBEAT)
  if not raw then return false end
  local ok, hb = pcall(decode, raw)
  if not ok or type(hb) ~= "table" then return false end
  if hb.instance == instance or type(hb.time) ~= "number" then return false end
  return os.time() - hb.time <= LOCK_MAX_AGE
end

-- Reaper objects ----------------------------------------------------------
local function item_guid(item)
  local _, guid = reaper.GetSetMediaItemInfo_String(item, "GUID", "", false)
  return guid
end

local function item_info(item, track_id)
  local take = reaper.GetActiveTake(item)
  local source = take and reaper.GetMediaItemTake_Source(take)
  local file = source and reaper.GetMediaSourceFileName(source, "") or ""
  return {
    id = item_guid(item),
    trackId = track_id,
    positionSec = reaper.GetMediaItemInfo_Value(item, "D_POSITION"),
    lengthSec = reaper.GetMediaItemInfo_Value(item, "D_LENGTH"),
    startOffsetSec = take and reaper.GetMediaItemTakeInfo_Value(take, "D_STARTOFFS") or 0,
    playRate = take and reaper.GetMediaItemTakeInfo_Value(take, "D_PLAYRATE") or 1,
    source = (file ~= "") and file or NULL,
    kind = (take and reaper.TakeIsMIDI(take)) and "midi" or "audio",
  }
end

-- Methods (closed list) ---------------------------------------------------
local running = true
local methods = {}

function methods.ping()
  return { pong = true, protocol = PROTOCOL, instance = instance, reaper = reaper.GetAppVersion() }
end

-- Regions (not markers), ordered by start. Project data reaches the model, so the list and the names are capped.
local REGIONS_LIST_MAX = 64
local REGION_NAME_READ_MAX = 64

local function bounded_name(name)
  name = tostring(name or ""):gsub("%c", " ")
  if #name <= REGION_NAME_READ_MAX then return name end
  local cut = REGION_NAME_READ_MAX
  -- Do not end inside a UTF-8 sequence: back up over continuation bytes (10xxxxxx) and the lead byte they belong to.
  local b = name:byte(cut + 1)
  while cut > 0 and b and b >= 0x80 and b < 0xC0 do
    cut = cut - 1
    b = name:byte(cut + 1)
  end
  return name:sub(1, cut)
end

local function list_regions()
  local regions = array()
  local i = 0
  while true do
    local next_index, is_region, start_sec, end_sec, name = reaper.EnumProjectMarkers3(0, i)
    if next_index == 0 then break end
    if is_region then regions[#regions + 1] = { name = name, startSec = start_sec, endSec = end_sec } end
    i = i + 1
  end
  table.sort(regions, function(a, b) return a.startSec < b.startSec end)
  local capped = array()
  for n = 1, math.min(#regions, REGIONS_LIST_MAX) do
    local r = regions[n]
    capped[n] = { name = bounded_name(r.name), startSec = r.startSec, endSec = r.endSec }
  end
  return capped
end

-- Fader gain to dB; -150 stands for minus infinity. Keep equal to TRACK_VOLUME_DB_SILENT in libs/core/src/daw.ts.
local function vol_to_db(vol)
  if type(vol) ~= "number" or vol <= 0 then return -150 end
  return 20 * math.log(vol, 10)
end

function methods.get_project_state()
  local tracks = array()
  for t = 0, reaper.CountTracks(0) - 1 do
    local track = reaper.GetTrack(0, t)
    local track_id = reaper.GetTrackGUID(track)
    local _, name = reaper.GetTrackName(track)
    local items = array()
    for i = 0, reaper.CountTrackMediaItems(track) - 1 do
      items[#items + 1] = item_info(reaper.GetTrackMediaItem(track, i), track_id)
    end
    local fx = array()
    for f = 0, reaper.TrackFX_GetCount(track) - 1 do
      local _, fx_name = reaper.TrackFX_GetFXName(track, f, "")
      fx[#fx + 1] = fx_name
    end
    local vol = reaper.GetMediaTrackInfo_Value(track, "D_VOL")
    tracks[#tracks + 1] = { id = track_id, name = name, volumeDb = vol_to_db(vol), fx = fx, items = items }
  end
  local master_track = reaper.GetMasterTrack(0)
  local master_fx = array()
  for f = 0, reaper.TrackFX_GetCount(master_track) - 1 do
    local _, fx_name = reaper.TrackFX_GetFXName(master_track, f, "")
    master_fx[#master_fx + 1] = fx_name
  end
  return {
    tempo = reaper.Master_GetTempo(),
    lengthSec = reaper.GetProjectLength(0),
    regions = list_regions(),
    tracks = tracks,
    master = {
      id = reaper.GetTrackGUID(master_track),
      volumeDb = vol_to_db(reaper.GetMediaTrackInfo_Value(master_track, "D_VOL")),
      fx = master_fx,
    },
  }
end

-- Closed list of plugins. Duplicate of ALLOWED_FX_PLUGINS in libs/core/src/daw.ts (the source of truth):
-- keep both in sync. Exact names only; anything else (paths, .dll, .vst3) is refused.
local FX_ALLOWED = {
  ["JS: Waveshaping Distortion"] = true,
  ["ReaLimit (Cockos)"] = true,
  ["ReaEQ (Cockos)"] = true,
  ["ReaComp (Cockos)"] = true,
  ["Vital (Vital Audio)"] = true,
  ["ReaSynth (Cockos)"] = true,
}

-- Closed list of FX configuration keys per plugin, and the values each accepts. Keep equal to
-- ALLOWED_FX_CONFIG in libs/core/src/daw.ts (Lua patterns instead of regular expressions).
local FX_CHAIN_MAX = 8
local FX_PARAMS_MAX = 64
local FX_CONFIG_MAX = 16
local FX_OPTION_MAX = 64

local FX_CONFIG_ALLOWED = {
  ["ReaEQ (Cockos)"] = { key = "^BANDENABLED%d$", value = "^[01]$" },
}

-- Closed lists for the Vital state. Duplicate of VITAL_MOD_SOURCES, VITAL_MOD_DESTINATIONS and VITAL_WAVETABLES in
-- libs/core/src/vital.ts (the source of truth): keep them in sync (a test compares them).
local VITAL_SOURCES = {
  "env_2",
  "env_3",
  "lfo_1",
  "lfo_2",
  "lfo_3",
  "lfo_4",
  "velocity",
  "note",
  "random_1",
  "macro_control_1",
  "macro_control_2",
  "macro_control_3",
  "macro_control_4",
}
local VITAL_DESTINATIONS = {
  "filter_1_cutoff",
  "filter_1_resonance",
  "filter_1_drive",
  "filter_2_cutoff",
  "osc_1_wave_frame",
  "osc_2_wave_frame",
  "osc_1_level",
  "osc_2_level",
  "osc_1_transpose",
  "osc_1_unison_detune",
  "osc_2_unison_detune",
  "osc_1_distortion_amount",
  "osc_1_pan",
}
local VITAL_WAVETABLES = {
  "sine",
  "triangle",
  "square",
  "saw",
  "basic_shapes",
}
local VITAL_MODULATIONS_MAX = 16
local VITAL_STATE_MAX_BYTES = 1024 * 1024
local VITAL_WAVE_SAMPLES = 2048

local function set_of(list)
  local set = {}
  for _, name in ipairs(list) do set[name] = true end
  return set
end
local VITAL_SOURCE_SET = set_of(VITAL_SOURCES)
local VITAL_DESTINATION_SET = set_of(VITAL_DESTINATIONS)
local VITAL_WAVETABLE_SET = set_of(VITAL_WAVETABLES)

-- Lower case, one separator kind, no repeated separators: Windows and UNC paths compare equal.
local function normalize_path(p)
  return (p:gsub("\\", "/"):gsub("/+", "/"):lower())
end

-- Refuses any path that is not under the workspace or that has `..` segments.
local function require_in_workspace(path)
  local norm = normalize_path(path)
  for segment in norm:gmatch("[^/]+") do
    if segment == ".." then fail("path_outside_workspace", "path has .. segments") end
  end
  local root = normalize_path(WORKSPACE):gsub("/$", "")
  if norm:sub(1, #root + 1) ~= root .. "/" then
    fail("path_outside_workspace", "path is outside the workspace")
  end
end

-- Runs `fn` as one undo block labelled "Copilot: <action>"; the block is closed even if `fn` fails.
local function undoable(action, fn)
  reaper.Undo_BeginBlock()
  local ok, result = pcall(fn)
  reaper.Undo_EndBlock("Copilot: " .. action, -1)
  if not ok then error(result, 0) end
  return result
end

local function track_ref(track)
  local _, name = reaper.GetTrackName(track)
  return { id = reaper.GetTrackGUID(track), name = name }
end

function methods.import_audio(params)
  local path = params.path
  if type(path) ~= "string" or path == "" then fail("invalid_params", "path must be a non-empty string") end
  require_in_workspace(path)
  -- Without this check a path Reaper cannot read becomes an empty item and no error.
  if not reaper.file_exists(path) then fail("file_not_found", "file does not exist") end
  return undoable("import_audio", function()
    local index = reaper.CountTracks(0)
    reaper.InsertTrackAtIndex(index, true)
    local track = reaper.GetTrack(0, index)
    if not track then fail("internal", "could not create the track") end
    local function abort(code, message)
      reaper.DeleteTrack(track)
      fail(code, message)
    end
    reaper.GetSetMediaTrackInfo_String(track, "P_NAME", path:match("[^/\\]+$") or "audio", true)
    reaper.SetOnlyTrackSelected(track)
    reaper.SetEditCurPos(0, false, false)
    reaper.InsertMedia(path, 0)
    if reaper.CountTrackMediaItems(track) < 1 then abort("internal", "Reaper did not create an item") end
    local item = reaper.GetTrackMediaItem(track, 0)
    if not item or reaper.GetMediaItemInfo_Value(item, "D_LENGTH") <= 0 then
      abort("internal", "the imported item is empty")
    end
    -- Time timebase right away: with the project default, a later tempo change stretches the item.
    reaper.SetMediaItemInfo_Value(item, "C_BEATATTACHMODE", 0)
    return { track = track_ref(track), item = item_info(item, reaper.GetTrackGUID(track)) }
  end)
end

function methods.set_tempo(params)
  local bpm = params.bpm
  if type(bpm) ~= "number" or bpm ~= bpm then fail("invalid_params", "bpm must be a number") end
  if bpm < 40 or bpm > 320 then fail("out_of_range", "bpm must lie within [40, 320]") end
  return undoable("set_tempo", function()
    reaper.SetCurrentBPM(0, bpm, true)
    return { tempo = reaper.Master_GetTempo() }
  end)
end

local function find_item(id)
  if type(id) ~= "string" or id == "" then fail("invalid_params", "itemId must be a non-empty string") end
  for i = 0, reaper.CountMediaItems(0) - 1 do
    local item = reaper.GetMediaItem(0, i)
    if item and item_guid(item) == id then
      local take = reaper.GetActiveTake(item)
      if not take then fail("item_not_found", "the item has no take") end
      return item, take
    end
  end
  fail("item_not_found", "no item with that id")
end

local function item_info_of(item)
  return item_info(item, reaper.GetTrackGUID(reaper.GetMediaItem_Track(item)))
end

local function require_audio(take)
  if reaper.TakeIsMIDI(take) then fail("item_not_audio", "the item is a MIDI item") end
end

local function number_param(params, name, min, max, integer)
  local v = params[name]
  if type(v) ~= "number" or v ~= v or v == math.huge or v == -math.huge then
    fail("invalid_params", name .. " must be a finite number")
  end
  if integer and v ~= math.floor(v) then fail("invalid_params", name .. " must be an integer") end
  if (min and v < min) or (max and v > max) then fail("invalid_params", name .. " is out of bounds") end
  return v
end

local MAX_MIDI_NOTES = 512

-- Positions and lengths are in quarter notes; the item keeps the project's timebase, so it follows the tempo.
function methods.create_midi_clip(params)
  local name = params.name
  if type(name) ~= "string" or #name < 1 or #name > 64 or name:find("%c") then
    fail("invalid_params", "name must be 1-64 characters without control characters")
  end
  local beats = number_param(params, "beats", 1, 768, true)
  local notes = params.notes
  if type(notes) ~= "table" or #notes < 1 or #notes > MAX_MIDI_NOTES then
    fail("invalid_params", "notes must hold 1 to " .. MAX_MIDI_NOTES .. " entries")
  end
  for i = 1, #notes do
    local n = notes[i]
    if type(n) ~= "table" then fail("invalid_params", "each note must be an object") end
    local beat = number_param(n, "beat", 0, nil)
    local length = number_param(n, "length", 0, nil)
    if length <= 0 then fail("invalid_params", "length must be positive") end
    if beat + length > beats + 1e-9 then fail("out_of_range", "a note ends after the item") end
    number_param(n, "pitch", 0, 127, true)
    number_param(n, "velocity", 1, 127, true)
  end
  return undoable("create_midi_clip", function()
    local index = reaper.CountTracks(0)
    reaper.InsertTrackAtIndex(index, true)
    local track = reaper.GetTrack(0, index)
    if not track then fail("internal", "could not create the track") end
    local function abort(code, message)
      reaper.DeleteTrack(track)
      fail(code, message)
    end
    reaper.GetSetMediaTrackInfo_String(track, "P_NAME", name, true)
    local item = reaper.CreateNewMIDIItemInProj(track, 0, beats, true)
    local take = item and reaper.GetActiveTake(item)
    if not take then abort("internal", "Reaper did not create a MIDI item") end
    for i = 1, #notes do
      local n = notes[i]
      local start_ppq = reaper.MIDI_GetPPQPosFromProjQN(take, n.beat)
      local end_ppq = reaper.MIDI_GetPPQPosFromProjQN(take, n.beat + n.length)
      reaper.MIDI_InsertNote(take, false, false, start_ppq, end_ppq, 0, n.pitch, n.velocity, true)
    end
    reaper.MIDI_Sort(take)
    local _, note_count = reaper.MIDI_CountEvts(take)
    if note_count ~= #notes then abort("internal", "the MIDI item does not hold every note") end
    reaper.UpdateArrange()
    return { track = track_ref(track), item = item_info(item, reaper.GetTrackGUID(track)) }
  end)
end

-- Caps duplicate MIDI_CLIPS_MAX, MIDI_CLIP_NOTES_MAX, MIDI_CLIPS_NOTES_TOTAL_MAX, MIDI_CLIP_BEATS_MAX and MIDI_CLIP_START_QN_MAX in libs/core/src/daw.ts.
local MIDI_CLIPS_MAX = 32
local MIDI_CLIP_NOTES_MAX = 512
local MIDI_CLIPS_NOTES_TOTAL_MAX = 4096
local MIDI_CLIP_BEATS_MAX = 256
local MIDI_CLIP_START_QN_MAX = 3072

-- One new track with several MIDI clips; positions are quarter notes from the project start. Everything is
-- validated before the project is touched, and the track is deleted if the work fails halfway.
function methods.create_midi_clips(params)
  local name = params.name
  if type(name) ~= "string" or #name < 1 or #name > 64 or name:find("%c") then
    fail("invalid_params", "name must be 1-64 characters without control characters")
  end
  local clips = params.clips
  if type(clips) ~= "table" or #clips < 1 or #clips > MIDI_CLIPS_MAX then
    fail("invalid_params", "clips must hold 1 to " .. MIDI_CLIPS_MAX .. " entries")
  end
  local previous_end = 0
  local total = 0
  for i = 1, #clips do
    local c = clips[i]
    if type(c) ~= "table" then fail("invalid_params", "each clip must be an object") end
    local start_qn = number_param(c, "startQn", 0, MIDI_CLIP_START_QN_MAX)
    local beats = number_param(c, "beats", 1, MIDI_CLIP_BEATS_MAX, true)
    if start_qn < previous_end - 1e-9 then fail("invalid_params", "clips must be in order and must not overlap") end
    previous_end = start_qn + beats
    local notes = c.notes
    if type(notes) ~= "table" or #notes < 1 or #notes > MIDI_CLIP_NOTES_MAX then
      fail("invalid_params", "notes must hold 1 to " .. MIDI_CLIP_NOTES_MAX .. " entries")
    end
    total = total + #notes
    if total > MIDI_CLIPS_NOTES_TOTAL_MAX then
      fail("invalid_params", "at most " .. MIDI_CLIPS_NOTES_TOTAL_MAX .. " notes in total")
    end
    for j = 1, #notes do
      local n = notes[j]
      if type(n) ~= "table" then fail("invalid_params", "each note must be an object") end
      local beat = number_param(n, "beat", 0, nil)
      local length = number_param(n, "length", 0, nil)
      if length <= 0 then fail("invalid_params", "length must be positive") end
      if beat + length > beats + 1e-9 then fail("out_of_range", "a note ends after its clip") end
      number_param(n, "pitch", 0, 127, true)
      number_param(n, "velocity", 1, 127, true)
    end
  end
  return undoable("create_midi_clips", function()
    local index = reaper.CountTracks(0)
    reaper.InsertTrackAtIndex(index, true)
    local track = reaper.GetTrack(0, index)
    if not track then fail("internal", "could not create the track") end
    local function abort(code, message)
      reaper.DeleteTrack(track)
      fail(code, message)
    end
    reaper.GetSetMediaTrackInfo_String(track, "P_NAME", name, true)
    local items = array()
    for i = 1, #clips do
      local c = clips[i]
      local item = reaper.CreateNewMIDIItemInProj(track, c.startQn, c.startQn + c.beats, true)
      local take = item and reaper.GetActiveTake(item)
      if not take then abort("internal", "Reaper did not create a MIDI item") end
      for j = 1, #c.notes do
        local n = c.notes[j]
        local start_ppq = reaper.MIDI_GetPPQPosFromProjQN(take, c.startQn + n.beat)
        local end_ppq = reaper.MIDI_GetPPQPosFromProjQN(take, c.startQn + n.beat + n.length)
        reaper.MIDI_InsertNote(take, false, false, start_ppq, end_ppq, 0, n.pitch, n.velocity, true)
      end
      reaper.MIDI_Sort(take)
      local _, note_count = reaper.MIDI_CountEvts(take)
      if note_count ~= #c.notes then abort("internal", "a MIDI item does not hold every note") end
      items[#items + 1] = {
        id = item_guid(item),
        positionSec = reaper.GetMediaItemInfo_Value(item, "D_POSITION"),
        lengthSec = reaper.GetMediaItemInfo_Value(item, "D_LENGTH"),
        notes = note_count,
      }
    end
    reaper.UpdateArrange()
    return { track = track_ref(track), items = items }
  end)
end

-- Duplicate of SECTION_ROLES in libs/core/src/structure.ts (the source of truth): keep both in sync.
local SECTION_ROLES = {
  "intro", "groove", "build", "pre_drop", "drop", "breakdown", "bridge", "outro",
}
local SECTION_ROLE_SET = set_of(SECTION_ROLES)
local ROLE_COLORS = {
  intro = { 90, 140, 200 }, groove = { 80, 170, 120 }, build = { 230, 150, 50 }, pre_drop = { 220, 200, 60 },
  drop = { 210, 60, 60 }, breakdown = { 60, 90, 200 }, bridge = { 150, 100, 190 }, outro = { 130, 130, 130 },
}
local REGIONS_MAX = 32
local REGION_QN_MAX = 3072 -- STRUCTURE_MAX_BARS (256) * 12 quarter notes

-- Positions are quarter notes from the project start; the tempo map converts them to seconds.
function methods.create_regions(params)
  local regions = params.regions
  if type(regions) ~= "table" or #regions < 1 or #regions > REGIONS_MAX then
    fail("invalid_params", "regions must hold 1 to " .. REGIONS_MAX .. " entries")
  end
  local previous_end = 0
  for i = 1, #regions do
    local r = regions[i]
    if type(r) ~= "table" then fail("invalid_params", "each region must be an object") end
    if type(r.name) ~= "string" or #r.name < 1 or #r.name > 40 or r.name:find("%c") then
      fail("invalid_params", "name must be 1-40 bytes without control characters")
    end
    if type(r.role) ~= "string" or not SECTION_ROLE_SET[r.role] then fail("invalid_params", "unknown role") end
    local start_qn = number_param(r, "startQn", 0, REGION_QN_MAX)
    local end_qn = number_param(r, "endQn", 0, REGION_QN_MAX)
    if start_qn >= end_qn then fail("invalid_params", "startQn must be below endQn") end
    if start_qn < previous_end - 1e-9 then fail("invalid_params", "regions must be in order and must not overlap") end
    previous_end = end_qn
  end
  if #list_regions() > 0 then fail("regions_exist", "the project already has regions") end
  return undoable("create_regions", function()
    for i = 1, #regions do
      local r = regions[i]
      local c = ROLE_COLORS[r.role]
      local color = reaper.ColorToNative(c[1], c[2], c[3]) | 0x1000000
      reaper.AddProjectMarker2(0, true, reaper.TimeMap2_QNToTime(0, r.startQn), reaper.TimeMap2_QNToTime(0, r.endQn), r.name, -1, color)
    end
    local created = list_regions()
    if #created ~= #regions then fail("internal", "Reaper did not create every region") end
    reaper.UpdateTimeline()
    return { regions = created }
  end)
end

-- Cuts by moving the take's start offset (no SplitMediaItem: it adds a fade). All values are absolute,
-- so repeating the call gives the same result.
function methods.slice(params)
  local source_bpm = number_param(params, "sourceBpm", 60, 320)
  local start_bar = number_param(params, "startBar", 1, nil, true)
  local bars = number_param(params, "bars", 1, 64, true)
  local beats_per_bar = number_param(params, "beatsPerBar", 1, 16, true)
  local offset_sec = number_param(params, "offsetSec", 0, nil)
  local item, take = find_item(params.itemId)
  require_audio(take)
  local source = reaper.GetMediaItemTake_Source(take)
  local source_length = source and reaper.GetMediaSourceLength(source) or 0
  if source_length <= 0 then fail("media_offline", "the item's source has no length") end
  local bar_sec = beats_per_bar * 60 / source_bpm
  local start_offs = offset_sec + (start_bar - 1) * bar_sec
  if start_offs + bars * bar_sec > source_length + 1e-6 then
    fail("out_of_range", "the slice goes past the end of the source")
  end
  return undoable("slice_loop", function()
    local rate = reaper.GetMediaItemTakeInfo_Value(take, "D_PLAYRATE")
    if rate <= 0 then fail("internal", "invalid play rate") end
    reaper.SetMediaItemTakeInfo_Value(take, "D_STARTOFFS", start_offs)
    reaper.SetMediaItemInfo_Value(item, "D_POSITION", 0)
    reaper.SetMediaItemInfo_Value(item, "D_LENGTH", bars * bar_sec / rate)
    reaper.UpdateArrange()
    return item_info_of(item)
  end)
end

-- Idempotent: the length at rate 1 is recovered from the current length and rate.
function methods.stretch(params)
  local source_bpm = number_param(params, "sourceBpm", 60, 320)
  local target_bpm = number_param(params, "targetBpm", 60, 320)
  local item, take = find_item(params.itemId)
  require_audio(take)
  local rate = target_bpm / source_bpm
  if rate < 0.5 or rate > 2 then fail("out_of_range", "the playback rate must lie within [0.5, 2]") end
  return undoable("time_stretch", function()
    local old_rate = reaper.GetMediaItemTakeInfo_Value(take, "D_PLAYRATE")
    local length_at_unit = reaper.GetMediaItemInfo_Value(item, "D_LENGTH") * old_rate
    reaper.SetMediaItemTakeInfo_Value(take, "B_PPITCH", 1)
    reaper.SetMediaItemTakeInfo_Value(take, "D_PLAYRATE", rate)
    reaper.SetMediaItemInfo_Value(item, "D_LENGTH", length_at_unit / rate)
    reaper.UpdateArrange()
    return item_info_of(item)
  end)
end

local function find_track(id)
  if type(id) ~= "string" or id == "" then fail("invalid_params", "trackId must be a non-empty string") end
  for t = 0, reaper.CountTracks(0) - 1 do
    local track = reaper.GetTrack(0, t)
    if track and reaper.GetTrackGUID(track) == id then return track end
  end
  fail("track_not_found", "no track with that id")
end

-- Like find_track, but the master track's GUID is accepted too. Only the fader and FX-chain commands
-- (set_track_volumes, apply_fx_chain, apply_mix) use it; every other command still cannot see the master.
local function find_track_or_master(id)
  if type(id) ~= "string" or id == "" then fail("invalid_params", "trackId must be a non-empty string") end
  local master = reaper.GetMasterTrack(0)
  if master and reaper.GetTrackGUID(master) == id then return master end
  return find_track(id)
end

-- Keep equal to TRACK_VOLUME_DB_MIN, TRACK_VOLUME_DB_MAX and TRACK_VOLUMES_MAX in libs/core/src/daw.ts.
local TRACK_VOLUME_DB_MIN = -60
local TRACK_VOLUME_DB_MAX = 6
local TRACK_VOLUMES_MAX = 64

-- Validates every spec before the first write; returns the targets and those whose fader would change.
local function validate_volumes(specs)
  if type(specs) ~= "table" or #specs < 1 or #specs > TRACK_VOLUMES_MAX then
    fail("invalid_params", "tracks must hold 1 to " .. TRACK_VOLUMES_MAX .. " entries")
  end
  local targets = {}
  local seen = {}
  for i = 1, #specs do
    local spec = specs[i]
    if type(spec) ~= "table" then fail("invalid_params", "each entry must be an object") end
    local track = find_track_or_master(spec.trackId)
    if seen[spec.trackId] then fail("invalid_params", "trackId repeated") end
    seen[spec.trackId] = true
    local db = spec.volumeDb
    if type(db) ~= "number" or db ~= db or db == math.huge or db == -math.huge then
      fail("out_of_range", "volumeDb must be a finite number")
    end
    if db < TRACK_VOLUME_DB_MIN or db > TRACK_VOLUME_DB_MAX then
      fail("out_of_range", "volumeDb must lie within [" .. TRACK_VOLUME_DB_MIN .. ", " .. TRACK_VOLUME_DB_MAX .. "]")
    end
    targets[i] = { track = track, db = db }
  end
  -- Reaper creates no undo point when a value is written unchanged, so only changing faders open a block.
  local changing = {}
  for i = 1, #targets do
    local current = vol_to_db(reaper.GetMediaTrackInfo_Value(targets[i].track, "D_VOL"))
    if math.abs(current - targets[i].db) > 1e-6 then changing[#changing + 1] = targets[i] end
  end
  return targets, changing
end

local function write_volumes(changing)
  for i = 1, #changing do
    reaper.SetMediaTrackInfo_Value(changing[i].track, "D_VOL", 10 ^ (changing[i].db / 20))
  end
  reaper.UpdateArrange()
end

local function read_back_volumes(targets)
  local out = array()
  for i = 1, #targets do
    local track = targets[i].track
    local _, name = reaper.GetTrackName(track)
    out[#out + 1] = {
      id = reaper.GetTrackGUID(track),
      name = name,
      volumeDb = vol_to_db(reaper.GetMediaTrackInfo_Value(track, "D_VOL")),
    }
  end
  return out
end

function methods.set_track_volumes(params)
  local targets, changing = validate_volumes(params.tracks)
  if #changing == 0 then return { tracks = read_back_volumes(targets), changed = 0 } end
  return undoable("set_track_volumes", function()
    write_volumes(changing)
    return { tracks = read_back_volumes(targets), changed = #changing }
  end)
end

local function find_param(track, fx, name)
  for p = 0, reaper.TrackFX_GetNumParams(track, fx) - 1 do
    local _, pname = reaper.TrackFX_GetParamName(track, fx, p, "")
    if pname == name then return p end
  end
  fail("param_not_found", "the plugin has no parameter " .. name)
end

local function display_number(text)
  local n = type(text) == "string" and tonumber(text:match("-?%d+%.?%d*")) or nil
  if not n then fail("internal", "cannot read a number from the displayed value") end
  return n
end

-- Sets a parameter so that the plugin DISPLAYS `target`. Cockos VSTs take normalized values, so the
-- displayed value is searched by bisection; JS plugins take real units directly.
local function set_param_displayed(track, fx, param, target, is_js)
  if is_js then
    local _, min, max = reaper.TrackFX_GetParam(track, fx, param)
    if target < min or target > max then fail("out_of_range", "the value is outside the plugin's range") end
    reaper.TrackFX_SetParam(track, fx, param, target)
    return
  end
  local function shown(n)
    local ok, text = reaper.TrackFX_FormatParamValueNormalized(track, fx, param, n, "")
    if not ok then fail("internal", "the plugin cannot format a parameter value") end
    return display_number(text)
  end
  local at0, at1 = shown(0), shown(1)
  local ascending = at1 >= at0
  local lo_val, hi_val = math.min(at0, at1), math.max(at0, at1)
  local tolerance = 0.01 + 1e-6 * (hi_val - lo_val)
  if target < lo_val - tolerance or target > hi_val + tolerance then
    fail("out_of_range", "the value is outside what the plugin shows")
  end
  local lo, hi = 0, 1
  for _ = 1, 40 do
    local mid = (lo + hi) / 2
    if (shown(mid) < target) == ascending then lo = mid else hi = mid end
  end
  -- The display is quantized: of the two ends of the last interval, keep the one that shows the closer value.
  local best = (math.abs(shown(lo) - target) <= math.abs(shown(hi) - target)) and lo or hi
  reaper.TrackFX_SetParamNormalized(track, fx, param, best)
end

-- Choice parameters (e.g. Vital switches) show text instead of a number: scan the normalized range in 1024
-- steps and keep the first position whose text equals the option exactly.
local function set_param_option(track, fx, param, option)
  for i = 0, 1023 do
    local normalized = i / 1023
    local _, text = reaper.TrackFX_FormatParamValueNormalized(track, fx, param, normalized, "")
    if text == option then
      reaper.TrackFX_SetParamNormalized(track, fx, param, normalized)
      local _, shown = reaper.TrackFX_GetFormattedParamValue(track, fx, param, "")
      if shown ~= option then fail("out_of_range", "the plugin did not keep the option") end
      return
    end
  end
  fail("out_of_range", "the plugin has no such option")
end

-- base64 ------------------------------------------------------------------
local B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
local B64_INDEX = {}
for i = 1, #B64 do B64_INDEX[B64:byte(i)] = i - 1 end
local B64_CHARS = {}
for i = 0, 63 do B64_CHARS[i] = B64:sub(i + 1, i + 1) end

local function base64_encode(data)
  local out, n = {}, 0
  for i = 1, #data, 3 do
    local a, b, c = data:byte(i, i + 2)
    local v = (a << 16) | ((b or 0) << 8) | (c or 0)
    n = n + 1
    out[n] = B64_CHARS[(v >> 18) & 63] .. B64_CHARS[(v >> 12) & 63]
      .. (b and B64_CHARS[(v >> 6) & 63] or "=") .. (c and B64_CHARS[v & 63] or "=")
  end
  return table.concat(out)
end

-- Returns nil when the text is not valid base64 (length not a multiple of 4, or foreign characters).
local function base64_decode(text)
  if #text % 4 ~= 0 then return nil end
  local out, n = {}, 0
  for i = 1, #text, 4 do
    local a, b, c, d = text:byte(i, i + 3)
    local pad = (d == 61 and 1 or 0) + (c == 61 and 1 or 0)
    if pad > 0 and i + 3 ~= #text then return nil end
    local va, vb = B64_INDEX[a], B64_INDEX[b]
    local vc = c == 61 and 0 or B64_INDEX[c]
    local vd = d == 61 and 0 or B64_INDEX[d]
    if not (va and vb and vc and vd) then return nil end
    local v = (va << 18) | (vb << 12) | (vc << 6) | vd
    n = n + 1
    out[n] = string.char((v >> 16) & 255, (v >> 8) & 255, v & 255):sub(1, 3 - pad)
  end
  return table.concat(out)
end

-- Vital state --------------------------------------------------------------
local WAVE_SHAPES = {
  sine = function(t) return math.sin(2 * math.pi * t) end,
  triangle = function(t)
    if t < 0.25 then return 4 * t end
    if t < 0.75 then return 2 - 4 * t end
    return 4 * t - 4
  end,
  square = function(t) return t < 0.5 and 1 or -1 end,
  saw = function(t) return 2 * t - 1 end,
}

-- One frame: 2048 little-endian float32 in [-1, 1], base64 encoded.
local function wave_data(shape)
  local f, samples = WAVE_SHAPES[shape], {}
  for i = 0, VITAL_WAVE_SAMPLES - 1 do
    samples[i + 1] = string.pack("<f", f(i / VITAL_WAVE_SAMPLES))
  end
  return base64_encode(table.concat(samples))
end

-- Same structure as the wavetable Vital loads by default ("Init"), with generated frames.
local FRAME_SHAPES = {
  sine = { { 0, "sine" } },
  triangle = { { 0, "triangle" } },
  square = { { 0, "square" } },
  saw = { { 0, "saw" } },
  basic_shapes = { { 0, "sine" }, { 85, "triangle" }, { 170, "saw" }, { 255, "square" } },
}

local function build_wavetable(template, shape)
  local keyframes = array()
  for _, frame in ipairs(FRAME_SHAPES[shape]) do
    keyframes[#keyframes + 1] = { position = frame[1], wave_data = wave_data(frame[2]) }
  end
  local components = array()
  components[1] = { type = "Wave Source", interpolation = 1, interpolation_style = 1, keyframes = keyframes }
  local groups = array()
  groups[1] = { components = components }
  local function keep(key, default) if template[key] ~= nil then return template[key] end return default end
  return {
    author = keep("author", ""),
    full_normalize = keep("full_normalize", true),
    remove_all_dc = keep("remove_all_dc", true),
    version = keep("version", ""),
    name = "Copilot " .. shape,
    groups = groups,
  }
end

local function read_vital_json(track, fx)
  local ok, chunk = reaper.TrackFX_GetNamedConfigParm(track, fx, "vst_chunk")
  if not ok or type(chunk) ~= "string" or chunk == "" then fail("internal", "cannot read the Vital state") end
  if #chunk > VITAL_STATE_MAX_BYTES then fail("internal", "the Vital state is too large") end
  local raw = base64_decode(chunk)
  if not raw then fail("internal", "the Vital state is not valid base64") end
  raw = raw:gsub("\0+$", "")
  local parsed, doc = pcall(decode, raw)
  if not parsed or type(doc) ~= "table" then fail("internal", "cannot parse the Vital state") end
  local settings = doc.settings
  if type(settings) ~= "table" or type(settings.modulations) ~= "table" or #settings.modulations ~= 64
    or type(settings.wavetables) ~= "table" or #settings.wavetables ~= 3 then
    fail("internal", "the Vital state has an unexpected shape")
  end
  return doc
end

-- What the plugin holds now: connections in use (in order) and the shapes the copilot generated.
local function summarize_vital(doc)
  local modulations = array()
  for _, slot in ipairs(doc.settings.modulations) do
    if type(slot) == "table" and slot.source ~= "" and slot.destination ~= "" then
      modulations[#modulations + 1] = { source = slot.source, destination = slot.destination }
    end
  end
  local wavetables = {}
  for i = 1, 3 do
    local name = doc.settings.wavetables[i] and doc.settings.wavetables[i].name
    local shape = type(name) == "string" and name:match("^Copilot (.+)$")
    if shape and VITAL_WAVETABLE_SET[shape] then wavetables["osc" .. i] = shape end
  end
  return { modulations = modulations, wavetables = wavetables }
end

local function write_vital_state(track, fx, state)
  local doc = read_vital_json(track, fx)
  local mods = state.modulations or {}
  for i = 1, 64 do
    local m = mods[i]
    doc.settings.modulations[i] = { destination = m and m.destination or "", source = m and m.source or "" }
  end
  for i = 1, 3 do
    local shape = state.wavetables and state.wavetables["osc" .. i]
    if shape then doc.settings.wavetables[i] = build_wavetable(doc.settings.wavetables[i], shape) end
  end
  local encoded = base64_encode(encode(doc) .. "\0")
  if #encoded > VITAL_STATE_MAX_BYTES then fail("internal", "the new Vital state is too large") end
  reaper.TrackFX_SetNamedConfigParm(track, fx, "vst_chunk", encoded)
  local summary = summarize_vital(read_vital_json(track, fx))
  local ok = #summary.modulations == #mods
  for i = 1, #mods do
    local got = summary.modulations[i]
    if not got or got.source ~= mods[i].source or got.destination ~= mods[i].destination then ok = false end
  end
  for i = 1, 3 do
    local shape = state.wavetables and state.wavetables["osc" .. i]
    if shape and summary.wavetables["osc" .. i] ~= shape then ok = false end
  end
  if not ok then fail("param_not_found", "Vital did not keep the requested state") end
  return summary
end

-- Checks the shape of `state` and that every name belongs to the closed lists.
local function validate_vital_state(entry)
  local state = entry.state
  if state == nil then return end
  if entry.plugin ~= "Vital (Vital Audio)" then fail("invalid_params", "state is only valid for Vital") end
  if type(state) ~= "table" or state == NULL then fail("invalid_params", "state must be an object") end
  for key in pairs(state) do
    if key ~= "modulations" and key ~= "wavetables" then fail("invalid_params", "unknown key in state") end
  end
  local mods = state.modulations
  if mods ~= nil then
    if type(mods) ~= "table" or mods == NULL then fail("invalid_params", "modulations must be an array") end
    if #mods > VITAL_MODULATIONS_MAX then fail("invalid_params", "too many modulation connections") end
    for _, m in ipairs(mods) do
      if type(m) ~= "table" or type(m.source) ~= "string" or type(m.destination) ~= "string" then
        fail("invalid_params", "each connection needs a source and a destination")
      end
      if not VITAL_SOURCE_SET[m.source] or not VITAL_DESTINATION_SET[m.destination] then
        fail("fx_not_allowed", "modulation source or destination is not in the allowed list")
      end
    end
  end
  local tables = state.wavetables
  if tables ~= nil then
    if type(tables) ~= "table" or tables == NULL then fail("invalid_params", "wavetables must be an object") end
    for key, shape in pairs(tables) do
      if key ~= "osc1" and key ~= "osc2" and key ~= "osc3" then fail("invalid_params", "unknown oscillator in wavetables") end
      if type(shape) ~= "string" then fail("invalid_params", "a wavetable must be a name") end
      if not VITAL_WAVETABLE_SET[shape] then fail("fx_not_allowed", "wavetable is not in the allowed list") end
    end
  end
end

-- Validates a whole chain before anything is written.
local function validate_chain(chain)
  if type(chain) ~= "table" or #chain == 0 then fail("invalid_params", "chain must be a non-empty array") end
  if #chain > FX_CHAIN_MAX then fail("invalid_params", "chain has too many entries") end
  for _, entry in ipairs(chain) do
    if type(entry) ~= "table" or type(entry.plugin) ~= "string" or type(entry.params) ~= "table" then
      fail("invalid_params", "each chain entry needs plugin and params")
    end
    if #entry.params > FX_PARAMS_MAX then fail("invalid_params", "too many parameters in one chain entry") end
    if type(entry.config) == "table" and #entry.config > FX_CONFIG_MAX then
      fail("invalid_params", "too many config settings in one chain entry")
    end
    if not FX_ALLOWED[entry.plugin] then fail("fx_not_allowed", "plugin is not in the allowed list") end
    for _, p in ipairs(entry.params) do
      local numeric = type(p) == "table" and type(p.value) == "number" and p.option == nil
      local named = type(p) == "table" and type(p.option) == "string" and p.value == nil
      if type(p) ~= "table" or type(p.name) ~= "string" or not (numeric or named) then
        fail("invalid_params", "each parameter needs a name and either a numeric value or an option text")
      end
      if p.option ~= nil and (#p.option < 1 or #p.option > FX_OPTION_MAX) then
        fail("invalid_params", "option text must be 1 to 64 characters")
      end
    end
    validate_vital_state(entry)
    if entry.config ~= nil and type(entry.config) ~= "table" then fail("invalid_params", "config must be an array") end
    for _, c in ipairs(entry.config or {}) do
      if type(c) ~= "table" or type(c.name) ~= "string" or type(c.value) ~= "string" then
        fail("invalid_params", "each config setting needs a string name and a string value")
      end
      local allowed = FX_CONFIG_ALLOWED[entry.plugin]
      if not allowed or not c.name:match(allowed.key) or not c.value:match(allowed.value) then
        fail("fx_not_allowed", "config setting is not in the allowed list")
      end
    end
  end
end

-- Adds the chain to the track; if any plugin fails, what was added is removed and the error propagates.
local function add_chain(track, track_id, chain)
  local added = {}
  local ok, result = pcall(function()
    local applied = array()
    for _, entry in ipairs(chain) do
      local fx = reaper.TrackFX_AddByName(track, entry.plugin, false, -1)
      if fx < 0 then fail("fx_not_found", "Reaper cannot load " .. entry.plugin) end
      added[#added + 1] = fx
      local is_js = entry.plugin:sub(1, 3) == "JS:"
      -- The state goes first: writing vst_chunk resets the plugin parameters to the written state.
      local state_out = NULL
      if entry.state ~= nil then state_out = write_vital_state(track, fx, entry.state) end
      local out = array()
      for _, p in ipairs(entry.params) do
        local index = find_param(track, fx, p.name)
        if p.option ~= nil then
          set_param_option(track, fx, index, p.option)
        else
          set_param_displayed(track, fx, index, p.value, is_js)
        end
        local _, text = reaper.TrackFX_GetFormattedParamValue(track, fx, index, "")
        out[#out + 1] = { name = p.name, text = text }
      end
      local config_out = array()
      for _, c in ipairs(entry.config or {}) do
        -- ReaEQ returns false from Set even when it applies the value (checked on Reaper 7.86), so the
        -- return value proves nothing: read the setting back and require what was asked.
        reaper.TrackFX_SetNamedConfigParm(track, fx, c.name, c.value)
        local known, value = reaper.TrackFX_GetNamedConfigParm(track, fx, c.name)
        if not known or value ~= c.value then
          fail("param_not_found", "the plugin did not take the setting " .. c.name)
        end
        config_out[#config_out + 1] = { name = c.name, value = value }
      end
      applied[#applied + 1] = { plugin = entry.plugin, params = out, config = config_out, state = state_out }
    end
    return { trackId = track_id, fx = applied }
  end)
  if not ok then
    for i = #added, 1, -1 do reaper.TrackFX_Delete(track, added[i]) end
    error(result, 0)
  end
  return result
end

function methods.apply_fx_chain(params)
  local track = find_track_or_master(params.trackId)
  local chain = params.chain
  validate_chain(chain)
  return undoable("apply_fx_chain", function()
    return add_chain(track, params.trackId, chain)
  end)
end

-- Faders and the master's FX chain in one undo block. Everything is validated before the first write;
-- the chain goes in before the faders so a plugin that fails to load leaves the project unchanged.
function methods.apply_mix(params)
  local targets, changing = validate_volumes(params.tracks)
  local chain = params.masterChain
  if chain == NULL then chain = nil end
  if chain ~= nil then validate_chain(chain) end
  if #changing == 0 and chain == nil then
    return { tracks = read_back_volumes(targets), changed = 0, master = NULL }
  end
  return undoable("apply_mix", function()
    local master_out = NULL
    if chain ~= nil then
      local master = reaper.GetMasterTrack(0)
      master_out = add_chain(master, reaper.GetTrackGUID(master), chain)
    end
    write_volumes(changing)
    return { tracks = read_back_volumes(targets), changed = #changing, master = master_out }
  end)
end

-- Render is synchronous: the bridge serves nothing else while it runs, and the heartbeat says
-- "rendering" so the client does not take the silence for a dead bridge. The output name is generated
-- by the server; if it already exists Reaper would open a modal dialog that blocks this script, so
-- that case is refused before calling Reaper.
function methods.render(params)
  local out = params.path
  if type(out) ~= "string" or out == "" then fail("invalid_params", "path must be a non-empty string") end
  local dir, name = out:match("^(.*)[/\\]([^/\\]+)%.[wW][aA][vV]$")
  if not dir or dir == "" or name == "" then fail("invalid_params", "path must name a .wav file") end
  require_in_workspace(out)
  local item, take = find_item(params.itemId)
  if reaper.file_exists(out) then fail("output_exists", "the output file already exists") end

  return undoable("render", function()
    -- Everything the render changes is saved first and restored afterwards, even if it fails.
    local selected = {}
    for i = 0, reaper.CountMediaItems(0) - 1 do
      local it = reaper.GetMediaItem(0, i)
      selected[#selected + 1] = { it, reaper.IsMediaItemSelected(it) }
    end
    local saved_str, saved_num = {}, {}
    for _, key in ipairs({ "RENDER_FILE", "RENDER_PATTERN", "RENDER_FORMAT" }) do
      local _, v = reaper.GetSetProjectInfo_String(0, key, "", false)
      saved_str[key] = v
    end
    for _, key in ipairs({ "RENDER_SETTINGS", "RENDER_BOUNDSFLAG", "RENDER_TAILFLAG" }) do
      saved_num[key] = reaper.GetSetProjectInfo(0, key, 0, false)
    end
    local prev_start, prev_end = reaper.GetSet_LoopTimeRange2(0, false, false, 0, 0, false)

    local ok, result = pcall(function()
      -- Put the media online; offline media renders as silence without any error.
      reaper.Main_OnCommand(40182, 0) -- select all items
      reaper.Main_OnCommand(40439, 0) -- set selected media online
      reaper.Main_OnCommand(40289, 0) -- unselect all items
      local source = reaper.GetMediaItemTake_Source(take)
      if not source or reaper.GetMediaSourceLength(source) <= 0 then
        fail("media_offline", "the item's source has no length")
      end

      local position = reaper.GetMediaItemInfo_Value(item, "D_POSITION")
      local length = reaper.GetMediaItemInfo_Value(item, "D_LENGTH")
      if length <= 0 then fail("render_failed", "the item has no length") end
      reaper.GetSet_LoopTimeRange2(0, true, false, position, position + length, false)
      reaper.GetSetProjectInfo_String(0, "RENDER_FILE", dir, true)
      reaper.GetSetProjectInfo_String(0, "RENDER_PATTERN", name, true)
      reaper.GetSetProjectInfo_String(0, "RENDER_FORMAT", "evaw", true) -- WAV
      reaper.GetSetProjectInfo(0, "RENDER_SETTINGS", 0, true)           -- master mix
      reaper.GetSetProjectInfo(0, "RENDER_BOUNDSFLAG", 2, true)         -- time selection
      reaper.GetSetProjectInfo(0, "RENDER_TAILFLAG", 0, true)

      state = "rendering"
      write_heartbeat()
      local rendered, err = pcall(reaper.Main_OnCommand, 42230, 0) -- render, most recent settings, auto-close
      state = "idle"
      write_heartbeat()
      last_beat = reaper.time_precise()
      if not rendered then fail("render_failed", tostring(err)) end

      if not reaper.file_exists(out) then fail("render_failed", "Reaper did not write the output file") end
      return { lengthSec = length }
    end)

    reaper.GetSet_LoopTimeRange2(0, true, false, prev_start, prev_end, false)
    for _, entry in ipairs(selected) do reaper.SetMediaItemSelected(entry[1], entry[2]) end
    for key, v in pairs(saved_str) do reaper.GetSetProjectInfo_String(0, key, v, true) end
    for key, v in pairs(saved_num) do reaper.GetSetProjectInfo(0, key, v, true) end
    reaper.UpdateArrange()
    if not ok then error(result, 0) end
    return result
  end)
end

-- Only undoes the copilot's own blocks: never the user's work.
function methods.undo()
  local label = reaper.Undo_CanUndo2(0)
  if type(label) ~= "string" or label:sub(1, 9) ~= "Copilot: " then
    fail("nothing_to_undo", "the last undo step is not the copilot's")
  end
  if reaper.Undo_DoUndo2(0) == 0 then fail("internal", "Reaper did not undo") end
  return { undone = label }
end

function methods.quit()
  running = false
  return { bye = true }
end

-- Request handling --------------------------------------------------------
local function respond(id, ok, payload)
  local body
  if ok then
    body = { id = id, ok = true, result = payload }
  else
    body = { id = id, ok = false, error = payload }
  end
  write_atomic(OUTBOX .. SEP .. id .. ".json", encode(body))
end

local function handle(file_name)
  local id = file_name:match("^([%w_%-]+)%.json$")
  if not id then return end
  local path = INBOX .. SEP .. file_name
  local raw = read_file(path)
  os.remove(path)
  if not raw then return end

  local parsed_ok, request = pcall(decode, raw)
  if not parsed_ok or type(request) ~= "table" then
    return respond(id, false, { code = "bad_request", message = "request is not valid JSON" })
  end
  if request.id ~= id or request.schemaVersion ~= PROTOCOL or type(request.method) ~= "string" then
    return respond(id, false, { code = "bad_request", message = "malformed request" })
  end
  local method = methods[request.method]
  if not method then
    return respond(id, false, { code = "unknown_method", message = "unknown method" })
  end
  local params = request.params
  if params ~= nil and type(params) ~= "table" then
    return respond(id, false, { code = "invalid_params", message = "params must be an object" })
  end

  local ok, result = pcall(method, params or {})
  if ok then
    return respond(id, true, result)
  end
  if type(result) == "table" and CODES[result.code] then
    return respond(id, false, { code = result.code, message = tostring(result.message or result.code) })
  end
  return respond(id, false, { code = "internal", message = tostring(result) })
end

local function poll()
  reaper.EnumerateFiles(INBOX, -1) -- refresh the listing
  local names = {}
  local i = 0
  while true do
    local name = reaper.EnumerateFiles(INBOX, i)
    if not name then break end
    if name:sub(-5) == ".json" then names[#names + 1] = name end
    i = i + 1
  end
  table.sort(names)
  for _, name in ipairs(names) do
    if not running then break end
    handle(name)
  end
end

-- Lifecycle ---------------------------------------------------------------
local function cleanup()
  -- Remove the heartbeat only if it is still ours.
  local raw = read_file(HEARTBEAT)
  local ok, hb = pcall(decode, raw or "")
  if ok and type(hb) == "table" and hb.instance == instance then os.remove(HEARTBEAT) end
end

-- Drop requests left over from a previous session: they must not run now.
local function clear_inbox()
  reaper.EnumerateFiles(INBOX, -1)
  local i = 0
  while true do
    local name = reaper.EnumerateFiles(INBOX, i)
    if not name then break end
    os.remove(INBOX .. SEP .. name)
    i = i + 1
  end
end

local function loop()
  if not running then
    cleanup()
    return
  end
  local ok, err = pcall(poll)
  if not ok then reaper.ShowConsoleMsg("Reaper Copilot bridge error: " .. tostring(err) .. "\n") end
  local now = reaper.time_precise()
  if now - last_beat >= HEARTBEAT_EVERY then
    write_heartbeat()
    last_beat = now
  end
  if running then
    reaper.defer(loop)
  else
    cleanup()
  end
end

-- Start only when no other instance is alive. A heartbeat left by a bridge that just died stays
-- "recent" for LOCK_MAX_AGE seconds, so wait that long before giving up. Note: launching this script
-- while it already runs makes Reaper terminate the running copy and start nothing; reload with the
-- `quit` method first.
local BOOT_WAIT = LOCK_MAX_AGE + 1
local boot_deadline = reaper.time_precise() + BOOT_WAIT

local function boot()
  if another_instance_alive() then
    if reaper.time_precise() > boot_deadline then
      reaper.ShowConsoleMsg("Reaper Copilot bridge: another instance is already running; this one did not start.\n")
      return
    end
    reaper.defer(boot)
    return
  end
  clear_inbox()
  reaper.atexit(cleanup)
  write_heartbeat()
  last_beat = reaper.time_precise()
  reaper.defer(loop)
end

reaper.defer(boot)
