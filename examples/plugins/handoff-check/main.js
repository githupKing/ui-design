// A small, read-only plugin using the MasterGo API subset.
mg.showUI(__html__, { width: 440, height: 400 });
const page = mg.document.currentPage;
const frames = (page.selection.length ? page.selection : page.children)
  .filter(node => node.type === 'FRAME' && node.isVisible);
const rows = frames.map(frame => {
  const layers = frame.findAll();
  return {
    id: frame.id, name: frame.name,
    size: Math.round(frame.width) + ' × ' + Math.round(frame.height),
    texts: layers.filter(node => node.type === 'TEXT').length,
    exports: [frame, ...layers].filter(node => node.exportSettings.length).length
  };
});
mg.ui.onmessage = async message => {
  if (message === 'close') return mg.closePlugin();
  const frame = frames.find(item => item.id === message);
  if (!frame) return;
  try {
    const png = await frame.exportAsync({format:'PNG',constraint:{type:'SCALE',value:1}});
    mg.ui.postMessage({png, name:frame.name});
  } catch (error) {
    mg.ui.postMessage({error:error.message});
  }
};
mg.ui.postMessage({rows});
