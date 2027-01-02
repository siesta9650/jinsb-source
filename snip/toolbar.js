// Native controls sit above the selection canvas. Frame measurements come from
// that canvas so hit areas follow its safe insets, rotation and selection.
const tools = [
  ['region','區域','rectangle.dashed'], ['full','全螢幕','arrow.up.left.and.arrow.down.right'],
  ['long','長截圖','arrow.up.and.down'],
  ['cancel','取消','xmark'], ['reset','重選','arrow.counterclockwise'],
  ['share','分享','square.and.arrow.up'], ['pin','釘選','pin'], ['ocr','OCR','text.viewfinder'],
  ['translate','翻譯','translate'],
  ['copy','複製','doc.on.doc'], ['save','儲存','square.and.arrow.down'],
  ['both','儲存並複製','plus.square.on.square']
];

function animate(view, key, from, to, duration) {
  try {
    const layer = optional(view,'layer');
    const animation = layer && optional(cls('CABasicAnimation'),'animationWithKeyPath:',key);
    if (!animation) return;
    animation.setFromValue_(from);
    animation.setToValue_(to);
    animation.setDuration_(duration);
    const easing = optional(cls('CAMediaTimingFunction'),'functionWithName:','easeOut');
    if (easing) animation.setTimingFunction_(easing);
    layer.addAnimation_forKey_(animation,'snip.'+key);
  } catch (_) {}
}
function toolPressed(owner, orig, button) {
  const s = session;
  if (!s || !s.web || s.leaving || !s.bars || locked()) return;
  const item = tools[Number(button.tag())-1];
  if (!item || !optional(owner,'isEqual:',s.root)) return;
  if (item[0] === 'cancel') { dismiss(s); return; }
  if (s.busy) return;
  if (!s.reduced) animate(button,'transform.scale',0.91,1,0.16);
  s.web.evaluateJavaScript_completionHandler_('window.tool('+JSON.stringify(item[0])+')',null);
}
function makeBars(s) {
  if (!EditorController || !cls('UIVisualEffectView') || !cls('UIButton')) return null;
  const panels = [];
  try {
    for (const top of s.pin?[false]:[true,false]) {
      const glass = optional(cls('UIGlassEffect'),'effectWithStyle:',0);
      const effect = glass || optional(cls('UIBlurEffect'),'effectWithStyle:',17);
      if (!effect) throw Error('material unavailable');
      const panel = cls('UIVisualEffectView').alloc().initWithEffect_(effect);
      panel.setHidden_(true);
      optional(panel,'setOverrideUserInterfaceStyle:',2);
      panel.setClipsToBounds_(true);
      const layer = panel.layer();
      optional(layer,'setCornerCurve:','continuous');
      layer.setCornerRadius_(top?27:26);
      if (!glass) {
        optional(layer,'setBorderWidth:',0.5);
        const line = cls('UIColor').colorWithRed_green_blue_alpha_(1,1,1,0.24);
        optional(layer,'setBorderColor:',optional(line,'CGColor'));
      }
      const group = {panel,top,items:[],shown:false,serial:0};
      panels.push(group);
      const order=s.pin?['pin','share','ocr','translate','copy','save','both','cancel'].map(id=>tools.findIndex(t=>t[0]===id)):
        tools.map((_,i)=>i).filter(i=>top?i<4:i>=4);
      for (const i of order) {
        const [id,title,symbol] = s.pin&&tools[i][0]==='pin'?['pin','刪除','trash']:tools[i];
        if (s.isLong && id==='long') continue;
        const name=tr(s.isLong && id==='full'?'長圖':title);
        const button = cls('UIButton').buttonWithType_(0);
        button.setTag_(i+1);
        button.setAccessibilityLabel_(id==='ocr'?tr('OCR 辨識文字'):id==='reset'?tr('重新框選'):name);
        button.setIsAccessibilityElement_(true);
        button.layer().setCornerRadius_(top?22:21);
        optional(button.layer(),'setCornerCurve:','continuous');
        button.addTarget_action_forControlEvents_(s.root,'snipTool:',64);
        const config = optional(cls('UIImageSymbolConfiguration'),'configurationWithPointSize:weight:',top?17:19,5);
        const icon = (config && optional(cls('UIImage'),'systemImageNamed:withConfiguration:',symbol)) ||
          optional(cls('UIImage'),'systemImageNamed:',symbol) ||
          (id==='translate' && optional(cls('UIImage'),'systemImageNamed:','globe'));
        const glyph = icon && cls('UIImageView').alloc().initWithImage_(icon);
        if (glyph) {
          glyph.setUserInteractionEnabled_(false);
          glyph.setContentMode_(1);
          glyph.setTintColor_(cls('UIColor').whiteColor());
          button.addSubview_(glyph);
        }
        const label = cls('UILabel').alloc().initWithFrame_([0,0,1,1]);
        label.setText_(id==='cancel' && !s.pin ? (glyph?'':'×') : name);
        label.setTextAlignment_(1);
        label.setTextColor_(cls('UIColor').whiteColor());
        label.setFont_(cls('UIFont').boldSystemFontOfSize_(top?15:12));
        label.setAdjustsFontSizeToFitWidth_(true);
        label.setMinimumScaleFactor_(0.78);
        label.setUserInteractionEnabled_(false);
        button.addSubview_(label);
        panel.contentView().addSubview_(button);
        const item = {id, button, label, glyph};
        group.items.push(item);
      }
    }
    for (const bar of panels) s.root.view().addSubview_(bar.panel);
    return {panels};
  } catch (_) {
    for (const bar of panels) optional(bar.panel,'removeFromSuperview');
    return null;
  }
}
function setBarVisibility(group, show, reduced) {
  if (show === group.shown) return;
  group.shown = show;
  const {panel,top} = group, serial = ++group.serial;
  panel.setUserInteractionEnabled_(show);
  if (show) panel.setHidden_(false);
  if (reduced) { if (!show) panel.setHidden_(true); return; }
  // Keep UIVisualEffectView and its parent at full alpha. Animate the
  // material's scale and translation, and fade the web canvas separately.
  const offset = top?-9:10;
  animate(panel.contentView(),'opacity',show?0:1,show?1:0,show?0.18:0.13);
  animate(panel,'transform.translation.y',show?offset:0,show?0:offset,show?0.21:0.14);
  animate(panel,'transform.scale',show?0.93:1,show?1:0.94,show?0.21:0.14);
  if (!show) after(0.12,()=>{if (group.serial===serial) panel.setHidden_(true);});
}
function updateBars(s, values) {
  if (values.length !== 14) return;
  s.reduced = !!values[13];
  if (!s.bars) return;
  const full = !!values[12];
  try {
    for (const group of s.bars.panels) {
      const {panel,top,items} = group;
      const frame = values.slice(top?4:8,top?8:12);
      const w=frame[2],h=frame[3];
      if (w<=0 || h<=0) { setBarVisibility(group,false,s.reduced); continue; }
      if (w>s.frame[2]+1 || h>s.frame[3]+1) throw Error('invalid frame');
      panel.setFrame_(frame);
      if (s.pin) {
        const width=(w-38)/4,height=(h-26)/2;
        for (let i=0;i<items.length;i++) {
          const {id,button,label,glyph}=items[i];
          const x=10+(i%4)*(width+6),y=10+Math.floor(i/4)*(height+6);
          button.setFrame_([x,y,width,height]);
          const tint=id==='both'?[.04,.48,.98,.94]:id==='pin'?[1,.2,.22,.17]:id==='cancel'?[1,1,1,.09]:null;
          button.setBackgroundColor_(tint?cls('UIColor').colorWithRed_green_blue_alpha_(...tint):clear());
          if (id==='pin') {
            const red=cls('UIColor').colorWithRed_green_blue_alpha_(1,.54,.51,1);
            label.setTextColor_(red);
            if(glyph)glyph.setTintColor_(red);
          }
          if (glyph) glyph.setFrame_([(width-22)/2,10,22,22]);
          label.setFrame_(glyph?[2,33,width-4,height-36]:[2,0,width-4,height]);
          optional(label,'setNumberOfLines:',2);
        }
        setBarVisibility(group,true,s.reduced);
        continue;
      }
      const inner = w-10, split=!top && !full && inner<8*44;
      const height = (h-10)/(split?2:1);
      const units=items.length-(full?2:1); // exclude Save + Copy and the hidden reset button
      const bothWidth = Math.min(inner-units*44,Math.max(english?79:65,Math.round(inner*0.21)));
      const unit = (inner-bothWidth)/units;
      let x=5,y=5,column=0;
      for (const {id,button,glyph,label} of items) {
        const hidden = full && id==='reset';
        button.setHidden_(hidden);
        if (hidden) continue;
        const fraction=s.isLong?(id==='region'?0.46:0.54):
          (english?{region:0.31,full:0.41,long:0.28}:{region:0.28,full:0.36,long:0.36})[id];
        if (split && column++===4) { x=5; y+=height; }
        const width = split?inner/4:top?(id==='cancel'?44:(inner-44)*fraction):
          id==='both'?bothWidth:unit;
        button.setFrame_([x,y,width,height]);
        const selected = top && id===(full?'full':'region');
        const tint = id==='both'?[0.04,0.48,0.98,1]:selected?[1,1,1,0.21]:null;
        button.setBackgroundColor_(tint?cls('UIColor').colorWithRed_green_blue_alpha_(...tint):clear());
        if (top) optional(button,'setSelected:',selected);
        const compact=top && id!=='cancel' && w<(english?317:284);
        const wrap=id==='both' && width<(english?67:54);
        if (id==='both') {
          label.setText_(wrap?(english?'Save +\nCopy':language==='zh-Hans'?'保存\n并复制':'儲存\n並複製'):tr('儲存並複製'));
          optional(label,'setNumberOfLines:',wrap?2:1);
        }
        if (glyph) glyph.setHidden_(compact);
        if (glyph && wrap) {
          glyph.setFrame_([(width-19)/2,2,19,19]);
          label.setFrame_([1,22,width-2,31]);
        } else if (glyph && !compact) {
          const contentWidth=english?(id==='region'?76:id==='long'?65:102):(id==='region'?55:71);
          const gx = id==='cancel'?(width-20)/2:Math.max(1,(width-contentWidth)/2);
          glyph.setFrame_(top?[gx,12,20,20]:[(width-22)/2,6,22,22]);
          label.setFrame_(top?[gx+22,0,width-2*gx-22,height]:[1,30,width-2,18]);
        } else label.setFrame_([1,0,width-2,height]);
        x+=width;
      }
      setBarVisibility(group,true,s.reduced);
    }
  } catch (_) {
    for (const {panel} of s.bars.panels) optional(panel,'removeFromSuperview');
    s.bars = null;
    s.web.evaluateJavaScript_completionHandler_('window.showWebTools()',null);
  }
}
function dismiss(s, done) {
  if (session!==s || s.leaving) return;
  s.leaving=true;
  const complete=()=>{
    if (session!==s) return;
    close();
    if (done && enabled && !locked()) done();
  };
  if (!s.web || s.reduced) { complete(); return; }
  optional(s.web,'evaluateJavaScript:completionHandler:','window.dismissEditor()',null);
  if (s.bars) for (const group of s.bars.panels) setBarVisibility(group,false,false);
  optional(s.root.view(),'setBackgroundColor:',clear());
  // Remove the frozen bitmap from view gradually but keep it out of exports.
  if (s.image) {
    animate(s.image,'opacity',1,0,0.15);
    optional(s.image,'setAlpha:',0);
  }
  after(0.14,complete);
}
