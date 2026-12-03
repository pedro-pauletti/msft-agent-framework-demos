"use client";

import { CopilotKitStyles, StreamingMarkdownDefaultRenderer } from "@copilotkit/react-core/v2";
import { AudioLines, Mic, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceTurn = {
  id: string;
  speaker: "user" | "assistant";
  text: string;
  state: "live" | "done" | "failed" | "interrupted" | "empty";
};

const voicePrompts = [
  "Qual é o status do pedido de código Z V, mil e um?",
  "Onde consta a entrega do pedido de código Z V, mil e dois?",
  "Qual foi a última movimentação desse pedido?",
];

type Capture = {
  context: AudioContext;
  stream: MediaStream;
  socket?: WebSocket;
  processor: AudioWorkletNode;
  bufferTime: number;
  sounds: Set<AudioBufferSourceNode>;
};

function flush(capture: Capture) {
  for (const node of capture.sounds) node.stop();
  capture.sounds.clear();
  capture.bufferTime = 0;
}

export function VoicePanel({ mediaKey, ready, running, disabled, status, failure, binding, turns, onStart, onStop }: {
  mediaKey: string; ready: boolean; running: boolean; disabled: boolean; status: string;
  failure?: string; binding?: string; turns: VoiceTurn[]; onStart: () => void; onStop: () => void;
}) {
  const [notice, setNotice] = useState("");
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [playing, setPlaying] = useState(false);
  const capture = useRef<Capture | null>(null);
  const generation = useRef(0);
  const acceptingAudio = useRef(false);
  const transcript = useRef<HTMLOListElement>(null);
  const follow = useRef(true);

  const cleanup = useCallback(() => {
    generation.current++;
    const active = capture.current;
    capture.current = null;
    if (!active) return;
    active.socket?.close();
    active.processor.port.onmessage = null;
    active.processor.disconnect();
    active.stream.getTracks().forEach((track) => track.stop());
    flush(active);
    void active.context.close();
  }, []);

  useEffect(() => cleanup, [cleanup]);
  useEffect(() => {
    if (!running && !starting) { cleanup(); setStopping(false); setPlaying(false); }
  }, [running, starting, cleanup]);
  useEffect(() => { acceptingAudio.current = ready; }, [ready]);
  useEffect(() => {
    if (turns.length === 0) follow.current = true;
    if (follow.current && transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [turns]);

  useEffect(() => {
    const active = capture.current;
    if (!mediaKey || !active) return;
    const base = process.env.NEXT_PUBLIC_VOICE_MEDIA_URL ?? "ws://127.0.0.1:8000";
    const socket = new WebSocket(`${base}/voice/media/${encodeURIComponent(mediaKey)}`);
    socket.binaryType = "arraybuffer";
    active.socket = socket;
    active.processor.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
      if (acceptingAudio.current && socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 48_000) socket.send(data);
    };
    socket.onmessage = ({ data }: MessageEvent<ArrayBuffer | string>) => {
      if (capture.current !== active) return;
      if (data === "clear") {
        flush(active);
        setPlaying(false);
        return;
      }
      if (!(data instanceof ArrayBuffer) || !data.byteLength || data.byteLength % 2) return;
      const pcm = new Int16Array(data);
      const audio = active.context.createBuffer(1, pcm.length, 24_000);
      const channel = audio.getChannelData(0);
      for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768;
      const source = active.context.createBufferSource();
      source.buffer = audio;
      source.connect(active.context.destination);
      active.bufferTime = Math.max(active.context.currentTime + 0.02, active.bufferTime);
      if (!active.sounds.size) setPlaying(true);
      active.sounds.add(source);
      source.onended = () => {
        active.sounds.delete(source);
        if (capture.current === active && !active.sounds.size) setPlaying(false);
      };
      source.start(active.bufferTime);
      active.bufferTime += audio.duration;
    };
    socket.onerror = () => {
      if (capture.current === active) setNotice("O canal de áudio não pôde ser aberto. Use o Dojo em http://127.0.0.1:3000.");
    };
    return () => { active.processor.port.onmessage = null; socket.close(); };
  }, [mediaKey]);

  async function start() {
    setStarting(true);
    setNotice("");
    const revision = ++generation.current;
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Abra o Dojo em http://127.0.0.1:3000 para permitir o microfone.");
      context = new AudioContext({ sampleRate: 24_000 });
      if (context.sampleRate !== 24_000) throw new Error("O navegador não conseguiu abrir o áudio em 24 kHz. Tente no Edge ou Chrome.");
      await context.resume();
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true }, video: false });
      await context.audioWorklet.addModule("/pcm-worklet.js");
      if (revision !== generation.current) {
        stream.getTracks().forEach((track) => track.stop());
        await context.close();
        return;
      }
      const processor = new AudioWorkletNode(context, "zava-pcm");
      context.createMediaStreamSource(stream).connect(processor);
      const silence = context.createGain();
      silence.gain.value = 0;
      processor.connect(silence).connect(context.destination);
      capture.current = { stream, context, processor, bufferTime: 0, sounds: new Set() };
      onStart();
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      if (context) await context.close();
      if (revision === generation.current) {
        const message = error instanceof DOMException && error.name === "NotAllowedError"
          ? "Permita o microfone nas configurações do navegador e tente novamente."
          : error instanceof DOMException && error.name === "NotFoundError"
            ? "Nenhum microfone encontrado. Conecte um microfone antes de iniciar."
            : error instanceof Error ? error.message : "Não foi possível iniciar o áudio.";
        setNotice(message);
      }
    } finally {
      if (revision === generation.current) setStarting(false);
    }
  }

  function end() {
    const connected = capture.current?.socket?.readyState === WebSocket.OPEN && ready;
    setStopping(true);
    cleanup();
    if (!connected) onStop();
  }

  return <div className="voice-panel" data-copilotkit>
    <CopilotKitStyles />
    <div className="voice-controls">
      {running ? <button type="button" className="button" disabled={stopping} onClick={end}>
        <Square size={15} aria-hidden="true" /> {stopping ? "Encerrando…" : "Encerrar voz"}
      </button> :
        <button type="button" className="button primary" disabled={disabled || starting} onClick={() => void start()}>
          <Mic size={16} aria-hidden="true" /> {starting ? "Aguardando microfone…" : "Ativar microfone"}
        </button>}
      <p className="voice-state" role="status"><i data-active={ready && running && !stopping} />
        {stopping ? "Encerrando sessão" : starting ? "Permita o acesso ao microfone" :
          playing && status === "Pronto para ouvir" ? "Respondendo em voz" : status}
      </p>
      {binding && <span className="voice-target">{binding}</span>}
    </div>
    {(notice || failure) && <p className="chat-alert" role="alert">{failure || notice}</p>}
    <section className="voice-prompts" aria-label="Sugestões de perguntas faladas">
      <h3>Experimente dizer</h3>
      <p>Ative o microfone e fale após “Pronto para ouvir”. Você pode fazer outra pergunta ou interromper a resposta falando normalmente.</p>
      <ul>{voicePrompts.map((prompt) => <li key={prompt}><AudioLines size={15} aria-hidden="true" /><q>{prompt}</q></li>)}</ul>
    </section>
    <section className="voice-transcript" aria-labelledby="voice-transcript-title">
      <header><h3 id="voice-transcript-title">Transcrição ao vivo</h3><span>Português (Brasil)</span></header>
      <p className="voice-hint">Sua fala aparece a cada pausa; a resposta aparece em trechos enquanto o agente fala. O Dojo não grava o áudio.</p>
      {turns.length ? <ol ref={transcript} className="voice-turns" aria-label="Turnos da conversa" onScroll={(event) => {
        const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
        follow.current = scrollHeight - scrollTop - clientHeight < 40;
      }} tabIndex={0}>
        {turns.map((turn) => <li key={turn.id} data-speaker={turn.speaker}>
          <div><strong>{turn.speaker === "user" ? "Você" : "Agente hospedado"}</strong>
            {turn.state === "live" && <small>Em andamento</small>}
            {turn.state === "interrupted" && <small>Interrompido</small>}
          </div>
          {turn.speaker === "assistant" && turn.text
            ? <StreamingMarkdownDefaultRenderer className="voice-markdown" content={turn.text} isStreaming={turn.state === "live"} caret={false} />
            : <p>{turn.text || (turn.state === "failed" ? "Não foi possível transcrever este trecho. Tente falar de novo."
              : turn.state === "empty" ? "O agente não retornou uma resposta neste turno. Você pode tentar de novo na mesma sessão."
              : turn.state === "live" ? "Aguardando a transcrição…" : "Sem transcrição disponível.")}</p>}
        </li>)}
      </ol> : <p className="voice-empty">As falas aparecem aqui quando a conversa começa.</p>}
    </section>
  </div>;
}
