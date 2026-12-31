/** Whether pictures should move less: what the device says, or what the player chose. */
const media = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
export const calm = {
  mode: 'auto',
  get matches() {
    return this.mode === 'auto' ? !!media?.matches : this.mode === 'reduced';
  },
};
