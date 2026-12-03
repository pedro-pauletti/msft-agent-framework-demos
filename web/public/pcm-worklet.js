class ZavaPcm extends AudioWorkletProcessor {
  constructor() {
    super();
    this.packet = new Int16Array(960);
    this.length = 0;
  }

  process(inputs) {
    for (const sample of inputs[0]?.[0] ?? []) {
      this.packet[this.length++] = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
      if (this.length === this.packet.length) {
        this.port.postMessage(this.packet.buffer, [this.packet.buffer]);
        this.packet = new Int16Array(960);
        this.length = 0;
      }
    }
    return true;
  }
}

registerProcessor("zava-pcm", ZavaPcm);
