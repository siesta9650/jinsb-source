// A local message handler avoids sending large PNGs through the title poll.
// Hosts without newClass can transfer one acknowledged chunk at a time.
const inkLimit = 8 * 1024 * 1024;
function attachInk(s, config) {
  if (!EditorController) return;
  const controller = optional(config,'userContentController');
  if (!controller) return;
  try {
    controller.addScriptMessageHandler_name_(s.root,'snipInk');
    s.inkController = controller;
  } catch (_) { /* The web view will use the title channel. */ }
}
function detachInk(s) {
  if (s.inkController) optional(s.inkController,'removeScriptMessageHandlerForName:','snipInk');
  s.inkController = s.chunks = null;
}
function receiveInk(owner, orig, controller, message) {
  const s = session;
  if (!s || !s.web || !s.inkController || s.busy || s.leaving ||
      !optional(owner,'isEqual:',s.root) || !stillEditing(s)) return;
  try {
    if (message.name() !== 'snipInk' || !optional(message.webView(),'isEqual:',s.web)) return;
    const packet = message.body();
    if (typeof packet !== 'string' || packet.length > inkLimit) throw Error();
    if (packet.startsWith('input:')) { textCommand(s,packet.slice(6)); return; }
    const split = packet.indexOf(':');
    if (split < 1) throw Error();
    acceptInk(s, Number(packet.slice(0,split)), packet.slice(split+1));
  } catch (_) { resume(s,'標註傳送失敗，請重試'); }
}
function acceptChunk(s, title) {
  if (s.busy || s.leaving) return;
  try {
    const match = /^Snip:\d+:ink:(\d+):(\d+):(\d+):(.+)$/.exec(title);
    if (!match) throw Error();
    const id = Number(match[1]), offset = Number(match[2]), total = Number(match[3]);
    const part = match[4];
    if (total > inkLimit || !total || part.length !== Math.min(total-offset,12288)) throw Error();
    if (!offset) s.chunks = {id, total, parts:[], next:0};
    const batch = s.chunks;
    if (!batch || batch.id !== id || batch.total !== total || offset !== batch.next) throw Error();
    batch.parts.push(part);
    batch.next += part.length;
    if (batch.next < total) {
      s.web.evaluateJavaScript_completionHandler_('window.nextInk('+id+','+batch.next+')',null);
    } else {
      s.chunks = null;
      acceptInk(s,id,batch.parts.join(''));
    }
  } catch (_) { s.chunks = null; resume(s,'標註資料不完整，請重試'); }
}
function acceptInk(s, id, packet) {
  if (!Number.isSafeInteger(id) || id <= (s.lastInk || 0)) return;
  const head = /^(copy|share|save|both|ocr|translate|pin):(\d+,\d+,\d+,\d+):/.exec(packet);
  if (!head) throw Error();
  const rect = head[2].split(',').map(Number);
  const png = packet.slice(head[0].length);
  if (!validRect(rect,s.size) || png.length%4 || !png.startsWith('iVBORw0KGgo')) throw Error();
  const data = cls('NSData').alloc().initWithBase64EncodedString_options_(png,0);
  const overlay = data && cls('UIImage').imageWithData_scale_(data,1);
  if (!overlay || !optional(overlay,'CGImage') || overlay.size().join() !== rect.slice(2).join()) throw Error();
  s.lastInk = id;
  s.ready = true;
  s.web.evaluateJavaScript_completionHandler_('window.inkAccepted('+id+')',null);
  commit(s,head[1],rect,overlay);
}
function composite(crop, overlay, rect) {
  // The crop keeps its original Core Image origin. Translate the transparent
  // layer there, including the bottom-left conversion already made by render().
  const [x,y,w,h] = rect, [iw,ih] = overlay.size();
  let layer = cls('CIImage').imageWithCGImage_(overlay.CGImage());
  layer = layer.imageByApplyingTransform_([w/iw,0,0,h/ih,x,y]);
  return layer.imageByCompositingOverImage_(crop).imageByCroppingToRect_(rect);
}
// Small local color samples for mosaics and translated text backgrounds.
function previewPNG(image,w,h,k,limit) {
  const width = Math.max(1,Math.round(w*k)), height = Math.max(1,Math.round(h*k));
  let data = null, src = '';
  try {
    data = drawBitmap({bitmap:image},[0,0,width,height],width,height,1,null,true);
  } catch (_) {}
  try {
    if (!data) {
      const ci = imageSource(image,true).source;
      const [x,y,iw,ih] = ci.extent(), sx = width/iw, sy = height/ih;
      const mini = ci.imageByApplyingTransform_([sx,0,0,sy,-x*sx,-y*sy]);
      const ctx = cls('CIContext');
      const space = optional(ctx,'defaultRGBColorSpace') ||
        cls('CIColor').colorWithRed_green_blue_alpha_(0,0,0,1).colorSpace();
      data = ctx.contextWithOptions_(null).PNGRepresentationOfImage_format_colorSpace_options_(
        mini.imageByCroppingToRect_([0,0,width,height]),24,space,{});
    }
    if (data && data.length() && data.length() <= limit) {
      const encoded = data.base64EncodedStringWithOptions_(0);
      if (encoded) src = 'data:image/png;base64,'+encoded;
    }
  } catch (_) {}
  return src;
}
function mosaicPreview(s) {
  const [w,h]=s.size;
  const src=previewPNG(s.input,w,h,Math.min(1,192/Math.max(w,h)),256*1024);
  if (!src) log('Snip · 馬賽克縮圖無法建立');
  s.web.evaluateJavaScript_completionHandler_('window.loadMosaic('+JSON.stringify(src)+')',null);
}
