/**
 * BroadcastChannel communication between presenter and viewer
 */

const CHANNEL_NAME = 'church-presentation';
const PING_INTERVAL_MS = 3000;
const CONNECTION_TIMEOUT_MS = 5000;

export const MESSAGE_TYPES = {
  SET_VERSE: 'SET_VERSE',
  SET_CHAPTER: 'SET_CHAPTER',
  NEXT_VERSE: 'NEXT_VERSE',
  PREVIOUS_VERSE: 'PREVIOUS_VERSE',
  NEXT_CHAPTER: 'NEXT_CHAPTER',
  PREVIOUS_CHAPTER: 'PREVIOUS_CHAPTER',
  BLACK_SCREEN: 'BLACK_SCREEN',
  WHITE_SCREEN: 'WHITE_SCREEN',
  SET_FONT_SIZE: 'SET_FONT_SIZE',
  SET_VIEWER_FONT: 'SET_VIEWER_FONT',
  SET_THEME: 'SET_THEME',
  REQUEST_FULLSCREEN: 'REQUEST_FULLSCREEN',
  EXIT_FULLSCREEN: 'EXIT_FULLSCREEN',
  SHOW_INSTRUCTION: 'SHOW_INSTRUCTION',
  PING: 'PING',
  PONG: 'PONG',
  VIEWER_READY: 'VIEWER_READY',
  FULLSCREEN_STATE: 'FULLSCREEN_STATE'
};

export class PresentationChannel {
  constructor(role = 'presenter') {
    this.role = role;
    this.channel = null;
    this.handlers = [];
    this.messageLog = { sent: [], received: [] };
    this.lastPongAt = 0;
    this.viewerReady = false;
    this.pingTimer = null;
    this._init();
  }

  _init() {
    if (typeof BroadcastChannel === 'undefined') {
      console.warn('BroadcastChannel not supported');
      return;
    }

    this.channel = new BroadcastChannel(CHANNEL_NAME);
    this.channel.onmessage = (event) => this._handleMessage(event.data);
  }

  _handleMessage(data) {
    if (!data || !data.type) return;

    this._log('received', data);

    if (data.type === MESSAGE_TYPES.PING && this.role === 'viewer') {
      this.send(MESSAGE_TYPES.PONG, { at: Date.now() });
      return;
    }

    if (data.type === MESSAGE_TYPES.PONG && this.role === 'presenter') {
      this.lastPongAt = Date.now();
      this.viewerReady = true;
      return;
    }

    if (data.type === MESSAGE_TYPES.VIEWER_READY && this.role === 'presenter') {
      this.viewerReady = true;
      this.lastPongAt = Date.now();
    }

    for (const handler of this.handlers) {
      handler(data);
    }
  }

  _log(direction, data) {
    const entry = { ...data, loggedAt: Date.now() };
    const log = this.messageLog[direction];
    log.unshift(entry);
    if (log.length > 20) log.pop();
  }

  send(type, payload = {}) {
    const message = {
      type,
      payload,
      timestamp: Date.now(),
      sender: this.role
    };

    if (this.channel) {
      this.channel.postMessage(message);
    }
    this._log('sent', message);
    return message;
  }

  onMessage(handler) {
    this.handlers.push(handler);
    return () => {
      this.handlers = this.handlers.filter((h) => h !== handler);
    };
  }

  ping() {
    this.send(MESSAGE_TYPES.PING, { at: Date.now() });
  }

  startHeartbeat() {
    if (this.role !== 'presenter') return;
    this.stopHeartbeat();
    this.ping();
    this.pingTimer = setInterval(() => this.ping(), PING_INTERVAL_MS);
  }

  stopHeartbeat() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  getConnectionStatus() {
    if (!this.channel) return 'disconnected';
    if (this.role === 'viewer') return 'connected';

    if (!this.viewerReady) return 'waiting';
    const elapsed = Date.now() - this.lastPongAt;
    if (elapsed > CONNECTION_TIMEOUT_MS) return 'disconnected';
    return 'connected';
  }

  getMessageLog() {
    return { ...this.messageLog };
  }

  close() {
    this.stopHeartbeat();
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
  }
}
