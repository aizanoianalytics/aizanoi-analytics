/** Gives back the page's own copy of what the graphics card has been handed. Whatever is still written to keeps its copy. No imports, so that tests can run it. */

function drop() {
  // A lost context reloads the page, so nobody ever asks for these numbers again; the empty array still tells the type.
  this.array = new this.array.constructor(0);
}

/** For geometry that never changes and that no code reads after it has been drawn. */
export function releaseGeometry(g) {
  if (g.userData.keep) return;
  if (!g.boundingSphere) g.computeBoundingSphere();
  for (const a of [g.index, ...Object.values(g.attributes)])
    if (a?.isBufferAttribute && !a.isInstancedBufferAttribute && a.usage === 35044 && a.array.length > 96) a.onUpload(drop);
}

export function releaseTree(root) {
  root.traverse((o) => o.isMesh && releaseGeometry(o.geometry));
}

/** Pictures that stay as they are, and what is known of them: squeeze.js packs them on the graphics card before the game begins. */
export const still = new Map();

/** For pictures painted or loaded once. A copy (`clone`) of such a texture would find nothing left to upload. */
export function releaseTexture(t, about = {}) {
  // Tables of numbers are no pictures: they must stay exact.
  if (!about.exact) still.set(t, about);
  const before = t.onUpdate;
  t.onUpdate = (q) => {
    before?.(q);
    t.onUpdate = null;
    const { image } = t;
    if (image?.isDataTexture || image?.data) image.data = null;
    else if (image?.close) image.close();
    else if (image?.getContext) image.width = image.height = 1;
  };
  return t;
}
