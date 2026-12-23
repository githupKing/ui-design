// The shell's file preview, designer and viewer run in the same browser realm.
// Resolve the vendor lazily so each micro-app reuses the initialized constructors,
// stage registry and global event handling instead of creating a second engine.
const root = typeof globalThis !== 'undefined' ? globalThis : window;
module.exports = root.Konva || require('design-konva-vendor').default;
