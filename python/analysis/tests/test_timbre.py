import numpy as np

from analysis.audio import load
from analysis.timbre import envelope_features, timbre_features

SR = 44100


def _load(write_wav, samples, name="x.wav"):
    return load(write_wav(name, samples.astype(np.float32)))


def _sine(freq=1000.0, seconds=2.0, amp=0.5):
    t = np.arange(int(seconds * SR)) / SR
    return amp * np.sin(2 * np.pi * freq * t)


def _hits(count=6, attack_ms=5.0, tau_ms=80.0, spacing=0.4):
    y = np.zeros(int((count * spacing + 0.8) * SR))
    rng = np.random.default_rng(1)
    attack = int(attack_ms / 1000 * SR)
    length = int(0.4 * SR)
    shape = np.concatenate(
        [np.linspace(0, 1, attack, endpoint=False), np.exp(-np.arange(length) / (tau_ms / 1000 * SR))]
    )
    t = np.arange(len(shape)) / SR
    carrier = np.sin(2 * np.pi * 150 * t)
    for i in range(count):
        start = int((0.2 + i * spacing) * SR)
        y[start : start + len(shape)] += 0.8 * shape * carrier
    del rng
    return y


def test_sine_centroid_is_near_its_frequency(write_wav):
    result = timbre_features(_load(write_wav, _sine()))
    assert abs(result["centroidHz"] - 1000) <= 20


def test_flatness_separates_noise_from_tone(write_wav):
    noise = np.random.default_rng(0).uniform(-0.5, 0.5, 2 * SR)
    assert timbre_features(_load(write_wav, noise, "n.wav"))["flatness"] > 0.5
    assert timbre_features(_load(write_wav, _sine(), "s.wav"))["flatness"] < 0.01


def test_silence_has_zero_timbre_and_no_hits(write_wav):
    audio = _load(write_wav, np.zeros(SR))
    assert timbre_features(audio) == {"centroidHz": 0.0, "rolloffHz": 0.0, "flatness": 0.0}
    assert envelope_features(audio) == {"hits": 0, "attackMs": 0.0, "decayMs": 0.0}


def test_sustained_pad_has_no_hits(write_wav):
    t = np.arange(3 * SR) / SR
    pad = 0.3 * (np.sin(2 * np.pi * 220 * t) + np.sin(2 * np.pi * 277 * t) + np.sin(2 * np.pi * 330 * t)) / 3
    pad *= np.minimum(1.0, t / 0.5)
    assert envelope_features(_load(write_wav, pad))["hits"] == 0


def test_detuned_pad_ripple_is_not_counted_as_hits(write_wav):
    # Detuned voices beat against each other: the fast envelope ripples by several dB,
    # as a supersaw pad does, but nothing rises from a floor and falls back.
    t = np.arange(4 * SR) / SR
    pad = np.zeros_like(t)
    for root in (220.0, 277.2, 329.6):
        for cents in (-18, -7, 0, 9, 21):
            pad += np.sin(2 * np.pi * root * 2 ** (cents / 1200) * t)
    pad *= 0.3 / np.max(np.abs(pad))
    pad *= np.minimum(1.0, t / 0.5)
    assert envelope_features(_load(write_wav, pad))["hits"] == 0


def test_exponential_hits_give_known_attack_and_decay(write_wav):
    tau = 80.0
    result = envelope_features(_load(write_wav, _hits(tau_ms=tau)))
    print("envelope", result)
    assert result["hits"] == 6
    assert abs(result["decayMs"] - 1.3816 * tau) <= 0.05 * 1.3816 * tau
    assert abs(result["attackMs"] - 5.0) <= 2.0
