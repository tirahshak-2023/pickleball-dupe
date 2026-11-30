import * as THREE from 'three';

// Records the world transform of every moving object so a rally can be replayed
// from a different camera at a different speed.
export class Recorder {
  constructor(objects, seconds = 14, fps = 60) {
    this.objs = objects;
    this.stride = objects.length * 7 + 1;
    this.cap = seconds * fps;
    this.buf = new Float32Array(this.cap * this.stride);
    this.count = 0;
    this.markCount = 0;
    this._qa = new THREE.Quaternion();
    this._qb = new THREE.Quaternion();
  }

  mark() { this.markCount = this.count; }

  record(t) {
    let o = (this.count % this.cap) * this.stride;
    const b = this.buf;
    b[o++] = t;
    for (const obj of this.objs) {
      const p = obj.position, q = obj.quaternion;
      b[o++] = p.x; b[o++] = p.y; b[o++] = p.z;
      b[o++] = q.x; b[o++] = q.y; b[o++] = q.z; b[o++] = q.w;
    }
    this.count++;
  }

  first() { return Math.max(this.markCount, this.count - this.cap); }
  frames() { return this.count - this.first(); }
  timeAt(i) { return this.buf[(i % this.cap) * this.stride]; }
  startTime() { return this.timeAt(this.first()); }
  endTime() { return this.timeAt(this.count - 1); }

  apply(t) {
    let lo = this.first(), hi = this.count - 1;
    if (hi < lo) return;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.timeAt(mid) <= t) lo = mid; else hi = mid;
    }
    const ta = this.timeAt(lo), tb = this.timeAt(hi);
    const u = tb > ta ? Math.min(1, Math.max(0, (t - ta) / (tb - ta))) : 0;
    const b = this.buf;
    let oa = (lo % this.cap) * this.stride + 1;
    let ob = (hi % this.cap) * this.stride + 1;
    for (const obj of this.objs) {
      obj.position.set(
        b[oa] + (b[ob] - b[oa]) * u,
        b[oa + 1] + (b[ob + 1] - b[oa + 1]) * u,
        b[oa + 2] + (b[ob + 2] - b[oa + 2]) * u,
      );
      this._qa.set(b[oa + 3], b[oa + 4], b[oa + 5], b[oa + 6]);
      this._qb.set(b[ob + 3], b[ob + 4], b[ob + 5], b[ob + 6]);
      obj.quaternion.slerpQuaternions(this._qa, this._qb, u);
      oa += 7; ob += 7;
    }
  }
}
