/** Catches a word out of the stream of keys, as long as the letters follow each other within a second and a half. */
export class Typed {
  constructor(words, gap = 1500) {
    this.words = words;
    this.gap = gap;
    this.text = '';
    this.at = 0;
    this.most = Math.max(...words.map((w) => w.length));
  }
  /** The word that ends with this letter, or null. */
  key(k, now) {
    if (typeof k !== 'string' || k.length !== 1) return null;
    const c = k.toLocaleLowerCase('en').replace('ı', 'i').replace('ş', 's').replace('ç', 'c').replace('ğ', 'g').replace('ö', 'o').replace('ü', 'u');
    if (now - this.at > this.gap) this.text = '';
    this.at = now;
    this.text = (this.text + c).slice(-this.most);
    const hit = this.words.find((w) => this.text.endsWith(w)) ?? null;
    if (hit) this.text = '';
    return hit;
  }
}
