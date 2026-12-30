# 声を作る。lines.py のせりふ → ../voice.js
# 必要なもの: VOICEVOX core 0.16.4、voicevox_onnxruntime 1.17.3、open_jtalk_dic、vvm 0.16.0 の 0.vvm、lameenc
# 使い方: python3 gen.py 部品のフォルダ 0.vvmの場所
import glob, io, base64, wave, os, sys, numpy as np, lameenc
H = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, H); sys.dont_write_bytecode = True
from lines import L
from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile
V, M = sys.argv[1:3]
o = Onnxruntime.load_once(filename=glob.glob(V + '/voicevox_onnx*/lib/*.so.1.17.3')[0])
S = Synthesizer(o, OpenJtalk(glob.glob(V + '/open_jtalk_dic*')[0]))
with VoiceModelFile.open(M) as f: S.load_voice_model(f)
R = []
for k, (who, t, sp, pitch) in L.items():
    q = S.create_audio_query(t, who)
    q.speed_scale = sp; q.pitch_scale = pitch; q.intonation_scale = 1.4
    q.pre_phoneme_length = .04; q.post_phoneme_length = .08; q.output_sampling_rate = 24000
    w = wave.open(io.BytesIO(S.synthesis(q, who)))
    x = np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(float) / 32768
    x = x / max(np.abs(x).max(), 1e-6) * .5
    i = np.where(np.abs(x) > .01)[0]; x = x[max(0, i[0] - 480):i[-1] + 1400]
    r = np.sqrt((x[np.abs(x) > .02] ** 2).mean()); x = np.tanh(x * .17 / r * 1.1) * .95   # 声の大きさをそろえる
    e = lameenc.Encoder(); e.set_bit_rate(48); e.set_in_sample_rate(24000); e.set_channels(1); e.set_quality(2); e.silence()
    R.append((k, base64.b64encode(bytes(e.encode((x * 32767).astype('<i2').tobytes()) + e.flush())).decode()))
    print(k, round(len(x) / 24000, 2), '/'.join(''.join(m.text for m in p.moras) + str(p.accent) for p in q.accent_phrases))
open(H + '/../voice.js', 'w').write('// 声：VOICEVOX:ずんだもん、VOICEVOX:四国めたん（base64 の MP3）\nconst VOICE = {\n' + ',\n'.join(f'"{k}": "{b}"' for k, b in R) + '\n};\n')
