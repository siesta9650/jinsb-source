// Host integration with simulated UIKit and a coordinate-coded image.
// The real iOS screenshot callback sequence must also be checked on a device.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const build=require('./build.cjs');
const entry=require('../source.json').packages.find(p=>p.id==='com.ting.snip');
const pkg=require('../'+entry.file);
assert.deepEqual(pkg,build());
assert(!/shortcuts:|XMLHttpRequest|http:\/\//i.test(pkg.script));
const urls=pkg.script.match(/https:\/\/[\w./-]+/g);
assert.deepEqual([...new Set(urls)].sort(),[
  'https://api-free.deepl.com/v2/translate',
  'https://api.cognitive.microsofttranslator.com/translate',
  'https://api.deepl.com/v2/translate',
  'https://api.deepseek.com/chat/completions',
  'https://api.openai.com/v1/chat/completions',
  'https://apii.xianyuw.cn/api/v1/youdao-translate',
  'https://translate.googleapis.com/translate_a/single',
  'https://translation.googleapis.com/language/translate/v2'
]);
assert.equal(pkg.script.match(/fetch\(/g).length,1);
const noop=()=>{};
const camera='相機控制 / Camera Control';
const cameraDown='_handleButtonDownAtTimestamp:isAccessibilityEvent:';
const cameraUp='_handleButtonUpAtTimestamp:forDownTimestamp:isAccessibilityEvent:';
const cameraGesture='_captureButtonGestureRecognizerAction:';
function simulate({trigger,three='action',model='iPhone16,1',actionAvailable=true,guided=false,available=true,backing='ci',missingSpace=false,ratio=1,
                   ignoreCrop=false,snapshotKind='wrapper',rotate=false,renderer='absent',
                   allowed=true,profileAllowed=true,vision=true,lines=['第一行','Line two'],
                   png='ok',tiff=false,jpeg=false,onDraw=null,material=null,photoStatus=3,
                   photoResult='success',copyFailed=false,classesAvailable=true,decodeInk,preview,failOverlay=false,
                   textInput=false,language,locale='zh-Hant-TW',saveSound,systemSound='normal',editor=true,
                   captureMode,scrollOverlays,frameStyle,askTranslateTarget,deeplKey='',translateEngine='Google Translate',translateTarget='繁體中文',googleCloudKey='',boxes,
                   presentation='service',nativeMarkup=null,windowDelay=120,cameraPath='click',setup}={}){
  const s={trigger,guided,systemTriples:0,systemHolds:0,t:0,hook:{},log:[],reads:0,writes:[],shares:[],locked:false,
    photos:[],panels:[],buttons:[],permissions:[],animations:[],sounds:[],edits:[],language,saveSound,
    seq:1,captures:0,stock:0,conversions:0,triggerStates:[],timers:[],screen:[0,0,393,852],frames:[],returns:[],presented:null,
    ocr:[],strings:[],lines,captureMode,scrollOverlays,frameStyle,askTranslateTarget,deeplKey,translateEngine,translateTarget,googleCloudKey,boxes,
    keys:[],displayed:null,orientation:0,attempts:[],draws:[],blocks:0};
  s.tick=ms=>{
    const end=s.t+ms;
    for(;;){
      const next=s.timers.filter(a=>a.at<=end).sort((a,b)=>a.at-b.at)[0];
      if(!next)break;
      s.t=next.at;
      next.at=next.repeat?next.at+next.repeat:Infinity;
      next.cb();
    }
    s.t=end;
  };
  function timer(sec,cb,repeating){
    const item={at:s.t+sec*1000,cb,repeat:repeating?sec*1000:0};
    s.timers.push(item);return ()=>{item.at=Infinity};
  }
  function color(){return 1}
  function objc(obj){
    const key=name=>name.replace(/:/g,'_');
    obj.respondsToSelector_=name=>typeof obj[key(name)]==='function';
    obj.call=(name,...args)=>obj[key(name)](...args);
    return obj;
  }
  const surface={},snapshot={},encoded={length:()=>35};
  function resultImage(data,scale){
    if(data===encoded)return bitmap;
    return objc({data,scale:()=>scale,size:()=>[data.width/scale,data.height/scale],
      CGImage:()=>data,imageOrientation:()=>0,drawInRect_:rect=>draw(rect,data),isKindOfClass_:type=>type===classes.UIImage});
  }
  function tile(x,y,width,height){
    return {length:()=>1,width,height,first:[x,y],last:[x+width-1,y+height-1]};
  }
  let target;
  function draw(rect,sourceImage){
    if(renderer==='throw')throw Error('draw failed');
    const values=Array.from(rect,n=>n||0);
    s.draws.push(values);
    const [x,y]=values;
    if(sourceImage?.ink){
      if(failOverlay)throw Error('overlay failed');
      target.data.ink=sourceImage.ink;
    }else target.data=ignoreCrop?tile(0,0,1179,2556):tile(-x||0,-y||0,...target.size);
    if(onDraw)onDraw(values,target.size,target.data,sourceImage);
  }
  const bitmap=objc({CIImage:()=>null,CGImage:()=>bitmap,imageOrientation:()=>0,drawInRect_:draw});
  const input=objc({size:()=>[393,852],scale:()=>3,isKindOfClass_:type=>type===classes.UIImage,
    drawInRect_:draw,
    imageOrientation:()=>rotate?3:0,CIImage:()=>backing==='ci'?source:null,CGImage:()=>backing==='cg'?input:null,
    imageByPreparingForDisplay:()=>backing==='prepared'?bitmap:null,
    ss_CGImageBacked:()=>{
      if(backing==='io')throw Error('representation unavailable');
      return backing==='ss'?bitmap:null;
    },
    ss_sdrSurfaceCGImage:()=>backing==='sdrCG'?bitmap:null,
    sdrSurface:()=>backing==='sdr'?surface:null,
    ioSurface:()=>backing==='io'?surface:null,
    ss_imageSurfaceFromImage:()=>backing==='snapshot'?snapshot:null,
    ss_pngDataWithImageDescription_:()=>backing==='encoded'?encoded:null
  });
  s.input=input;
  const previous=objc({makeKeyWindow:()=>s.keys.push('previous'),isHidden:()=>false});
  const scene=objc({screen:()=>screen,activationState:()=>0,keyWindow:()=>previous});
  const source={colorSpace:()=>missingSpace?null:88,extent:()=>[0,0,1179*ratio,2556*ratio],
    imageByApplyingOrientation_:o=>{s.orientation=o;return source},
    imageByCroppingToRect_:rect=>({rect:Array.from(rect),respondsToSelector_:()=>false})};
  function encode(crop,space,type){
    s.attempts.push(type);
    assert.equal(space,1);
    assert.notEqual(crop,source);
    if(type==='PNG'&&png==='throw')throw Error('PNG failed');
    if(type==='PNG'&&png==='empty')return {length:()=>0};
    if(type==='PNG'&&png!=='ok'||type==='TIFF'&&!tiff||type==='JPEG'&&!jpeg)return null;
    s.conversions++;
    const [x,y,width,height]=ignoreCrop?[0,0,1179,2556]:crop.rect;
    return {...tile(x,2556*ratio-y-height,width,height),ink:crop.ink};
  }
  const context=objc({
    workingFormat:()=>31,
    PNGRepresentationOfImage_format_colorSpace_options_(crop,format,space){
      assert.equal(format,24);return encode(crop,space,'PNG');
    },
    TIFFRepresentationOfImage_format_colorSpace_options_(crop,format,space){
      assert.equal(format,31);return encode(crop,space,'TIFF');
    },
    JPEGRepresentationOfImage_colorSpace_options_:(crop,space)=>encode(crop,space,'JPEG')
  });
  const alloc=methods=>({alloc:()=>methods});
  const view=objc({setBackgroundColor_:noop,addSubview_:item=>{if(item===s.field)item.mounted=true},
    safeAreaInsets:()=>[59,0,34,0],
    keyboardLayoutGuide:()=>objc({layoutFrame:()=>[0,527,393,s.field?.focused&&textInput!=='hidden'&&
      (textInput!=='retry'||s.focusAttempts>1)?325:34]})});
  const root=objc({view:()=>view,isEqual_:v=>v===root,
    snipImage_didFinishSavingWithError_contextInfo_:noop,presentedViewController:()=>s.presented,
    dismissViewControllerAnimated_completion_:()=>{s.presented=null},
    presentViewController_animated_completion_:sheet=>{
      if(sheet.modal)s.modal=sheet;
      else{s.presented=sheet;s.shares.push(sheet.image)}
    }});
  const web={setFrame_:rect=>s.webFrame=rect,setOpaque_:noop,setBackgroundColor_:noop,respondsToSelector_:()=>false,
    scrollView:()=>({setBackgroundColor_:noop,setContentInsetAdjustmentBehavior_:noop,setBounces_:noop,setScrollEnabled_:noop}),
    stopLoading:noop,evaluateJavaScript_completionHandler_:code=>s.returns.push(code),
    title:()=>s.title,loadHTMLString_baseURL_:html=>{s.html=html;s.title='Snip:1:layout:0,0,393,852'+(material?',75,60,243,54,0,0,0,0,0,0':'')}};
  objc(Object.assign(web,{isEqual_:v=>v===web}));
  const controller=objc({
    addScriptMessageHandler_name_:(owner,name)=>{assert.equal(owner,root);s.handler=name},
    removeScriptMessageHandlerForName_:name=>{assert.equal(name,s.handler);s.handler=null}
  });
  s.post=(body,who=root,view=web)=>{
    assert.equal(s.handler,'snipInk');
    s.methods['userContentController:didReceiveScriptMessage:'][1](who,noop,controller,
      {name:()=>s.handler,body:()=>body,webView:()=>view});
  };
  const screen=objc({bounds:()=>s.screen,scale:()=>3,isEqual_:other=>other===screen});
  const take=()=>{
    s.captures++;s.triggerStates.push(!!s.visible);
    if(snapshotKind==='nil')return null;
    if(snapshotKind==='direct')return input;
    return objc({image:()=>input,screen:()=>snapshotKind==='other'?{isEqual_:()=>false}:screen});
  };
  const request=objc({setRecognitionLevel_:v=>s.level=v,setUsesLanguageCorrection_:noop,
    setAutomaticallyDetectsLanguage_:v=>s.auto=v,setPreferBackgroundProcessing_:noop,
    supportedRecognitionLanguagesAndReturnError_:()=>['zh-Hant','zh-Hans','en-US','ja-JP'],
    setRecognitionLanguages_:langs=>s.langs=Array.from(langs),
    results:()=>s.lines.map((line,i)=>objc({boundingBox:()=>s.boxes?s.boxes[i]:[.1,.85-i*.08,.5,.06],
      topCandidates_:n=>n===1?[{string:()=>line}]:[]}))});
  const captureButton=objc({isEqual_:o=>o===captureButton,_isSOSActive:()=>!!s.sos});
  s.cameraControl=cameraPath==='absent'?null:captureButton;
  const classes={
    NSLocale:objc({preferredLanguages:()=>[locale]}),
    SSScreenCapturer:systemSound==='missing'?null:objc({playScreenshotSound:()=>{
      if(systemSound==='error')throw Error('unavailable');
      s.sounds.push('screenshot');
    }}),
    UIDevice:objc({currentDevice:()=>objc({_playSystemSound_:value=>s.sounds.push(value)})}),
    SSUIService:editor&&alloc({init:()=>objc({showScreenshotUIForImage_options_:(image,options)=>{
      assert(options && options.defaults);s.edits.push(image);
      presentScreenshot();
    }})}),
    SSUIServiceOptions:alloc({init:()=>({defaults:true})}),
    SBCombinationHardwareButtonActions:{instancesRespondToSelector_:key=>key==='performTakeScreenshotAction'},
    SBLockHardwareButtonActions:{instancesRespondToSelector_:key=>three==='action'&&key==='performTriplePressActions'},
    SBLockHardwareButton:{instancesRespondToSelector_:key=>three==='gesture'&&key==='triplePress:'},
    SBActionHardwareButton:{instancesRespondToSelector_:key=>actionAvailable&&key==='performActionsForButtonLongPress:'},
    SBCaptureHardwareButton:objc({instancesRespondToSelector_:key=>
      cameraPath==='gesture'?key===cameraGesture:cameraPath==='partial'?key===cameraUp:
        cameraPath!=='missing'&&[cameraDown,cameraUp].includes(key)}),
    SBCaptureHardwareButtonFullPressRecognizer:{},
    AXBackBoardServer:objc({server:()=>objc({isGuidedAccessActive:()=>s.guided})}),
    SSScreenCaptureAbilityCheck:objc({abilityCheck:()=>objc({isAbleToTakeScreenshots:()=>allowed})}),
    MCProfileConnection:objc({sharedConnection:()=>objc({isScreenShotAllowed:()=>profileAllowed})}),
    SSScreenSnapshotter:snapshotKind!=='options'&&available?objc({snapshotterForScreen_:arg=>{
      assert.equal(arg,screen);return objc({takeScreenshot:take});
    }}):null,
    SSSnapshotter:available?{instancesRespondToSelector_:()=>true,
      alloc:()=>({init:()=>objc({_captureScreen_withScreenshotOptions_:take})})}:null,
    SSScreenCapturerScreenshotOptions:alloc({init:()=>({})}),
    UISystemGestureView:{instancesRespondToSelector_:()=>true},
    _UISystemGestureWindow:{instancesRespondToSelector_:()=>true},
    VNRecognizeTextRequest:vision?alloc({init:()=>request}):null,
    VNImageRequestHandler:vision?alloc({initWithCGImage_options_:pixels=>({
      performRequests_error_:list=>{assert.equal(list[0],request);s.ocr.push(pixels);return vision!=='failed'}
    })}):null,
    UIPasteboard:{generalPasteboard:()=>({hasImages:()=>true,image:()=>{s.reads++;return input},
      setImage_:img=>{if(copyFailed)throw Error('busy');s.writes.push(img)},setString_:value=>s.strings.push(value)})},
    UIScreen:{mainScreen:()=>screen},
    NSData:alloc({initWithBase64EncodedString_options_:(encoded,options)=>{
      assert.equal(options,0);return decodeInk&&decodeInk(encoded);
    }}),
    UIImage:objc({imageWithData_scale_:resultImage,
      imageWithCGImage_scale_orientation_:(pixels,scale,o)=>{assert.equal(o,0);return resultImage(pixels,scale)},
      imageWithCIImage_:ci=>ci===source?{drawInRect_:draw}:null,
      ss_cgImageBackedImageFromImageSurface_:value=>value===snapshot?bitmap:null}),
    UIGraphicsImageRendererFormat:{preferredFormat:()=>objc({
      setScale_:v=>s.renderScale=v,setOpaque_:v=>s.opaque=v,setPreferredRange_:v=>s.range=v
    })},
    UIGraphicsImageRenderer:alloc({initWithSize_format_:size=>({
      PNGDataWithActions_:fn=>{
        target={size:Array.from(size)};fn();s.thumb=target;
        return {length:()=>1,base64EncodedStringWithOptions_:()=>preview&&preview(target)};
      },
      imageWithActions_:fn=>{
        target={size:Array.from(size)};
        if(renderer!=='silent')fn();
        if(renderer==='nil')return null;
        return resultImage(target.data||tile(0,0,...size),1);
      }
    })}),
    CIColor:{colorWithRed_green_blue_alpha_:()=>({colorSpace:()=>1})},
    CIImage:objc({imageWithCGImage_:img=>img.ink?{
      imageByApplyingTransform_:matrix=>{
        if(failOverlay)throw Error('composition failed');
        s.inkMatrix=Array.from(matrix);
        return {imageByCompositingOverImage_:crop=>({imageByCroppingToRect_:rect=>{
          assert.deepEqual(Array.from(rect),crop.rect);return {...crop,ink:img.ink};
        }})};
      }
    }:img===bitmap||img.width||backing==='cg'?source:null,
      imageWithIOSurface_:value=>value===surface?source:null,
      alloc:()=>({initWithImage_:()=>backing==='ui'?source:null})}),
    CIContext:objc({contextWithOptions_:()=>context,defaultRGBColorSpace:()=>missingSpace?null:1}),
    UIApplication:{sharedApplication:()=>objc({connectedScenes:()=>({allObjects:()=>[scene]}),
      captureHardwareButton:()=>s.cameraControl,
      valueForKey_:key=>{ assert.equal(key,'screenCapturer'); return s.capturer }})},
    SBLockScreenManager:{respondsToSelector_:()=>true,
      sharedInstance:()=>({respondsToSelector_:()=>true,isUILocked:()=>s.locked})},
    UIColor:{clearColor:color,whiteColor:color,colorWithRed_green_blue_alpha_:color},
    UIWindow:alloc({initWithWindowScene_:()=>objc({isHidden:()=>!s.visible,isKeyWindow:()=>true,makeKeyWindow:()=>s.keys.push('editor'),
      makeKeyAndVisible:()=>{s.visible=true},windowLevel:()=>s.windowLevel,setWindowLevel_:n=>s.windowLevel=n,setUserInteractionEnabled_:noop,
      setHidden_:v=>{s.visible=!v},setFrame_:v=>s.windowFrame=Array.from(v),setRootViewController_:noop,setOpaque_:noop,setBackgroundColor_:noop})}),
    UILabel:alloc({initWithFrame_:()=>({setText_:v=>s.toast=v,setAdjustsFontSizeToFitWidth_:noop,setMinimumScaleFactor_:noop,
      setFrame_:noop,setUserInteractionEnabled_:noop,setTextColor_:noop,setBackgroundColor_:noop,
      setClipsToBounds_:noop,setTextAlignment_:noop,layer:()=>({setCornerRadius_:noop}),setFont_:noop})}),
    UIFont:{boldSystemFontOfSize_:noop},
    UIViewController:alloc({init:()=>root}),
    UIActivityViewController:alloc({initWithActivityItems_applicationActivities_:items=>{
      assert.equal(items.length,1,'no extra image is offered for saving');
      return {image:items[0],popoverPresentationController:()=>null};
    }}),
    UIImageView:alloc({initWithImage_:image=>{if(image.symbol)return toolbarObj({setTintColor_:noop,setContentMode_:noop});s.displayed=image;return {setUserInteractionEnabled_:noop,
      setFrame_:r=>s.frames.push(Array.from(r)),setImage_:v=>s.displayed=v}}}),
    WKWebViewConfiguration:alloc({init:()=>objc({userContentController:()=>controller})}),
    WKWebView:alloc({initWithFrame_configuration_:()=>web})
  };
  // A successfully returned service call can still leave the screen unchanged.
  // Simulate the system window independently from the image handoff.
  function presentScreenshot(){
    if(windowDelay==null)return;
    timer(windowDelay/1000,()=>{s.systemVisible=true});
  }
  classes.SSScreenshotsWindow={};
  const win=objc({isHidden:()=>!s.systemVisible,alpha:()=>s.transparent?0:1,
    hasRemoteViewController:()=>!s.remoteMissing,isKindOfClass_:type=>type===classes.SSScreenshotsWindow});
  objc(Object.assign(classes.UIWindow,{allWindowsIncludingInternalWindows_onlyVisibleWindows_:()=>[win]}));
  if(presentation==='direct'||presentation==='noSurface'){
    classes.SSScreenCapturerPresentationOptions=alloc({init:()=>objc({effectivePresentationMode:()=>17})});
    s.capturer=objc({isKindOfClass_:type=>type===classes.SSScreenCapturer,screenshotsWindow:()=>win,
      _environmentDescriptionFromImage_:image=>{
        s.env=objc({image,imageSurface:()=>presentation==='direct'?surface:null,
          setImagePixelSize_:size=>s.pixelSize=Array.from(size),imagePixelSize:()=>s.pixelSize,
          setImageScale_:scale=>s.imageScale=scale,imageScale:()=>s.imageScale,
          setPresentationMode_:n=>s.mode=n,setSkipShutterSound_:v=>s.skipSound=v,
          setCanAutosaveToFiles_:v=>s.autosave=v});
        return s.env;
      },
      preheatWithPresentationOptions_:opts=>s.preheated=opts.effectivePresentationMode(),
      _sendEnvironmentDescription_withCompletion_:(env,done)=>{
        s.sent=env;s.edits.push(env.image);done();presentScreenshot();
      }
    });
  }
  if(nativeMarkup){
    const nav=objc({setLeftBarButtonItem_:v=>s.markupClose=v,setRightBarButtonItem_:v=>s.markupShare=v,
      setTitle_:v=>s.navTitle=v});
    const builtIn=nativeMarkup==='builtIn';
    const markup=objc({setImage_:image=>s.markupImage=image,view:()=>view,
      viewIfLoaded:()=>objc({window:()=>s.visible&&nativeMarkup!=='blank'?win:null}),
      navBar:()=>builtIn?objc({isHidden:()=>false}):null,navItem:()=>nav,navigationItem:()=>nav,
      contentViewController:()=>nativeMarkup==='empty'?null:{},setAnnotationEditingEnabled_:v=>s.editable=v,
      setToolbarHidden_:v=>s.toolbarHidden=v, setShowShareButtonInToolbar_:noop,
      presentedViewController:()=>s.markupSheet,
      presentViewController_animated_completion_:sheet=>{s.markupSheet=sheet;s.shares.push(sheet.image)},
      dismissViewControllerAnimated_completion_:()=>s.markupSheet=null,
      dataRepresentationEmbeddingSourceImageAndEditModel_error_:(embed,error)=>{
        s.embedSource=embed;
        if(nativeMarkup==='exportError')return null;
        return {...s.markupImage.data,extraMarkup:true};
      }});
    classes.MarkupViewController={instancesRespondToSelector_:key=>markup.respondsToSelector_(key),
      alloc:()=>({init:()=>markup})};
    classes.UINavigationController=alloc({initWithRootViewController_:vc=>{s.navigation=vc;return root}});
    classes.UIBarButtonItem=alloc({initWithBarButtonSystemItem_target_action_:(icon,owner,sel)=>{
      const item=objc({icon,isEqual_:o=>item===o,tap:()=>s.methods[sel][1](owner,noop,item)});
      return item;
    }});
  }
  if(textInput){
    s.focusAttempts=0;s.reloads=0;
    if(classesAvailable)classes.UIViewController=alloc({init:()=>objc({
      modal:true,view:()=>view,setModalPresentationStyle_:style=>assert.equal(style,5),
      presentingViewController:()=>s.modal&&root,dismissViewControllerAnimated_completion_:()=>s.modal=null
    })});
    classes.UIFont.systemFontOfSize_=n=>n;
    classes.UITextView=alloc({initWithFrame_textContainer_:(frame,container)=>{
      assert.equal(container,null);
      if(textInput==='unavailable')return null;
      const f=s.field=objc({frame:Array.from(frame),mounted:false,focused:false,
        setFrame_:r=>f.frame=Array.from(r),setBackgroundColor_:noop,setTextColor_:noop,setFont_:noop,
        setText_:v=>f.value=v,text:()=>f.value,setSelectedRange_:v=>f.range=Array.from(v),
        unmarkText:()=>{if(f.composition)f.value+=f.composition;f.composition=''},
        becomeFirstResponder:()=>{
          assert(f.mounted&&s.visible&&s.windowLevel===0);s.focusAttempts++;
          return f.focused=textInput!=='denied'&&(textInput!=='late'||s.focusAttempts>1);
        },
        reloadInputViews:()=>s.reloads++,markedTextRange:()=>f.composition||null,
        isFirstResponder:()=>f.focused,resignFirstResponder:()=>{f.focused=false;f.resigned=true},
        removeFromSuperview:()=>{assert(f.resigned);f.mounted=false}
      });
      return f;
    }});
  }
  const photoLibrary=objc({
    legacySaveImageToCameraRoll_completionTarget_completionSelector_contextInfo_:(image,owner,reply,contextInfo)=>{
      assert.equal(reply,'snipImage:didFinishSavingWithError:contextInfo:');assert.equal(contextInfo,null);
      if(photoResult==='throw')throw Error('unavailable');
      s.photos.push(image);
      const done=()=>s.methods[reply][1](owner,noop,image,photoResult==='error'?objc({code:()=>355}):null,null);
      s.photoDone=done;
      if(photoResult!=='pending')timer(0.025,done);
    }
  });
  const toolbarObj=props=>{
    const layer=objc({setCornerRadius_:noop,setCornerCurve_:noop,setBorderWidth_:noop,setBorderColor_:noop,
      addAnimation_forKey_:(_,key)=>s.animations.push(key)});
    const item=objc({layer:()=>layer,setFrame_:v=>item.frame=Array.from(v),setHidden_:v=>item.hidden=v,
      setUserInteractionEnabled_:v=>item.active=v,addSubview_:noop,removeFromSuperview:noop,
      addGestureRecognizer_:g=>item.swipe=g,
      setBackgroundColor_:noop,setAccessibilityLabel_:v=>item.label=v,setIsAccessibilityElement_:noop,
      setTitle_forState_:name=>item.title=name,setTitleColor_forState_:noop,isEqual_:obj=>item===obj,
      setTag_:tag=>item.id=tag,tag:()=>item.id,setClipsToBounds_:noop,setOverrideUserInterfaceStyle_:noop,
      addTarget_action_forControlEvents_:(owner,sel,event)=>{
        assert.equal(event,64);item.tap=()=>s.methods[sel][1](owner,noop,item);
      },...props});
    return item;
  };
  if(material){
    classes.UIActivityIndicatorView=alloc(objc({initWithActivityIndicatorStyle_:()=>toolbarObj({
      setColor_:noop,startAnimating:()=>s.spinners=(s.spinners||0)+1
    })}));
    classes.UISwipeGestureRecognizer=alloc({initWithTarget_action_:(owner,sel)=>{
      const g=objc({isEqual_:v=>g===v,setDirection_:v=>{g.direction=v},fire:()=>s.methods[sel][1](owner,noop,g)});
      return g;
    }});
    classes.UIImageView.alloc().initWithFrame_=v=>toolbarObj({
      setImage_:value=>s.thumbnail=value,setContentMode_:noop
    });
    classes.UIButton={buttonWithType_:()=>{const b=toolbarObj({});s.buttons.push(b);return b}};
    classes.UIVisualEffectView=alloc({initWithEffect_:effect=>{
      const group=toolbarObj({effect,contentView:()=>view});s.panels.push(group);return group;
    }});
    if(material==='glass')classes.UIGlassEffect=objc({effectWithStyle_:()=>material});
    classes.UIBlurEffect=objc({effectWithStyle_:()=> 'blur'});
    classes.CABasicAnimation=objc({animationWithKeyPath_:()=>({
      setFromValue_:noop,setToValue_:noop,setDuration_:noop
    })});
    classes.UIImage.systemImageNamed_=key=>({symbol:key});
  }
  classes.PHPhotoLibrary=objc({
    authorizationStatusForAccessLevel_:level=>{s.permissions.push(level);return photoStatus},
    sharedPhotoLibrary:()=>photoResult==='unsupported'?null:photoLibrary
  });
  if(setup)setup(s,classes,objc);
  vm.runInNewContext(pkg.script,{device:{model},cls:key=>classes[key]||null,hook:(c,k,cb)=>{s.hook[k]=cb;return true},
    callback:renderer==='absent'?undefined:fn=>{s.blocks++;return ()=>{try{fn()}catch(e){s.callbackError=e}}},
    newClass:classesAvailable?(name,base,methods)=>{s.methods=methods;return alloc({init:()=>root})}:undefined,
    onPost:(name,fn)=>s.lockComplete=fn,
    onPrefs:cb=>s.change=cb,pref:key=>s[key],onSwitch:cb=>s.enable=cb,
    after:(sec,cb)=>timer(sec,cb),every:(sec,cb)=>timer(sec,cb,true),whenGone:noop,
    log:msg=>s.log.push(msg),Date:{now:()=>s.t}});
  const button={};
  s.press=()=>{
    const orig=()=>{s.stock++;return 57};
    return s.hook.performTakeScreenshotAction?s.hook.performTakeScreenshotAction(button,orig):orig();
  };
  s.hold=()=>{
    const orig=()=>{s.systemHolds++;return 72};
    const hold=s.hook['performActionsForButtonLongPress:'];
    return hold?hold(objc({_isSOSActive:()=>!!s.sos}),orig,{}):orig();
  };
  s.nativeCamera=[];
  const fireCamera=(selector,owner,...args)=>{
    const orig=()=>{s.nativeCamera.push(selector);return 34};
    return s.hook[selector]?s.hook[selector](owner,orig,...args):orig();
  };
  let stamp=0;
  s.cameraDown=(ax=false)=>fireCamera(cameraDown,captureButton,++stamp,ax);
  s.cameraUp=(ax=false,owner=captureButton,delta=0)=>fireCamera(cameraUp,owner,stamp+.5,stamp+delta,ax);
  s.cameraGesture=(state,full=true,owner=captureButton)=>fireCamera(cameraGesture,owner,
    objc({state:()=>state,isKindOfClass_:c=>full&&c===classes.SBCaptureHardwareButtonFullPressRecognizer}));
  s.clickCamera=()=>{if(cameraPath==='gesture')s.cameraGesture(3);else {s.cameraDown();s.cameraUp()}};
  s.triple=(state=3)=>{
    const orig=()=>{s.systemTriples++;return 43};
    const actions=objc({_isSOSActive:()=>!!s.sos});
    if(s.hook.performTriplePressActions)return s.hook.performTriplePressActions(actions,orig);
    if(s.hook['triplePress:'])return s.hook['triplePress:'](objc({buttonActions:()=>actions}),orig,objc({state:()=>state}));
    return orig();
  };
  s.gesture=(name,edge=0,main=true)=>{
    const host=objc({screen:()=>main?screen:{}});
    return s.hook['gestureRecognizerShouldBegin:'](host,()=>true,objc({class:()=>name,edges:()=>edge}));
  };
  s.begin=()=>{s.press();s.tick(400)};
  s.action=action=>{s.title='Snip:'+(++s.seq)+':'+action;s.tick(420)};
  return s;
}
if(require.main!==module){module.exports=simulate;return}
const noExport=s=>{
  assert.equal(s.stock,0);
  assert.equal(s.reads,0);
  assert.equal(s.writes.length+s.shares.length+s.strings.length+s.photos.length+s.permissions.length,0);
};
for (const backing of ['ci','ui','cg','prepared','ss','sdrCG','sdr','io','snapshot','encoded']) {
  const s=simulate({backing,missingSpace:backing==='ci'});
  s.press();assert.equal(s.captures,1);assert(s.visible);noExport(s);
  assert.equal(s.displayed.data.width,1179);assert.equal(s.displayed.data.height,2556);
  s.tick(400);assert.match(s.html,/const \[W,H\]=\[1179,2556\]/);
  s.press();s.tick(1000);assert.equal(s.captures,1);assert(s.visible);
  s.action('copy:31,75,318,133');
  assert.equal(s.writes.length,1,s.log.join('\n'));
  const {data}=s.writes[0];
  assert.deepEqual(data.first,[31,75]);assert.deepEqual(data.last,[348,207]);
  assert.deepEqual([data.width,data.height],[318,133]);
  assert.equal(s.stock,0);assert.equal(s.displayed,null);assert.equal(s.captures,1);
  assert.equal(s.shares.length+s.strings.length,0);
  assert(s.log[0].includes(pkg.version));assert.deepEqual(s.keys,['editor','previous']);
  s.tick(2200);assert(!s.visible);
}
for(const snapshotKind of ['wrapper','direct','options'])for(const action of ['copy','share','ocr']){
  for(const full of [false,true]){
    let secondSource;
    const s=simulate({snapshotKind,renderer:'ok',backing:'ss',png:'nil',
      onDraw:(_,size,out,src)=>{if(src)secondSource=src}});
    s.begin();const frozen=s.displayed;
    assert(frozen);assert.notEqual(frozen,s.input);noExport(s);
    s.action(action+':'+(full?'0,0,1179,2556':'900,2400,279,156'));
    assert.equal(s.captures,1);assert.equal(s.stock,0);assert.equal(s.reads,0);
    assert.equal(s.displayed,null);assert.equal(s.callbackError,undefined);
    assert.equal(s.blocks,1);assert.equal(s.renderScale,1);assert.equal(s.range,2);
    assert.deepEqual(s.attempts,[]);assert.equal(s.draws.length,full?1:2);
    assert.equal(s.writes.length,Number(action==='copy'));assert.equal(s.shares.length,Number(action==='share'));
    assert.equal(s.permissions.length+s.photos.length,0);
    assert.equal(s.strings.length,Number(action==='ocr'));assert.equal(s.ocr.length,Number(action==='ocr'));
    const result=action==='ocr'?s.ocr[0]:(s.writes[0]||s.shares[0]).data;
    if(full)assert.equal(result,frozen.data);
    else {
      assert.equal(secondSource,frozen.data);
      assert.notEqual(result,frozen.data);
      assert.deepEqual(s.draws[1],[-900,-2400,1179,2556]);
    }
    assert.deepEqual([result.width,result.height],full?[1179,2556]:[279,156]);
    assert.deepEqual(result.first,full?[0,0]:[900,2400]);assert.deepEqual(result.last,[1178,2555]);
    if(action==='ocr'){
      assert.deepEqual(s.strings,['第一行\nLine two']);
      assert(!s.log.join('').includes('第一行'));
      assert.equal(s.level,0);assert.equal(s.auto,true);
      assert.deepEqual(s.langs,['zh-Hant','zh-Hans','en-US','ja-JP']);
    } else if(action==='share'){
      assert.equal(s.presented.image.data,result);s.presented=null;s.tick(150);assert(!s.visible);
    }
  }
}
{
  const s=simulate();s.begin();
  assert.equal(s.methods.preferredScreenEdgesDeferringSystemGestures[1](),15);
  const frozen=s.displayed;
  s.tick(135000);assert(s.visible);assert.equal(s.displayed,frozen);
  for(const name of ['SBHomeGesturePanGestureRecognizer','SBCoverSheetPresentationManager','SBNotificationCenterGestureRecognizer','SBFluidSwitcherGestureRecognizer']){
    assert.equal(s.gesture(name),false);assert.equal(s.gesture(name,0,false),true);
  }
  for(const edge of [1,4])assert.equal(s.gesture('UIScreenEdgePanGestureRecognizer',edge),false);
  assert.equal(s.gesture('UIScreenEdgePanGestureRecognizer',2),true);
  assert.equal(s.gesture('VoiceOverEdgePan',1),true);assert.equal(s.gesture('Emergency',4),true);
  assert.equal(s.gesture('Tap'),true);
  s.screen=[0,0,852,393];s.tick(400);
  assert(s.visible);assert.equal(s.displayed,frozen);assert.equal(s.captures,1);assert.deepEqual(s.webFrame,s.screen);
  s.action('cancel');assert(!s.visible);assert.equal(s.displayed,null);noExport(s);
  assert.equal(s.gesture('SBHomeGesturePanGestureRecognizer'),true);
}
{
  const s=simulate({renderer:'ok'});s.press();
  s.action('share:10,20,320,101');
  assert.equal(s.shares.length,1);assert.equal(s.shares[0].data.width,320);
  assert.equal(s.stock,0);assert.equal(s.captures,1);
  assert.equal(s.gesture('SBHomeGesturePanGestureRecognizer'),true);
  s.locked=true;s.tick(300);assert(!s.visible);assert(!s.presented);
}
for(const mode of ['cancel','lock','lockComplete','disable','invalid','lateCancel','lateLock']){
  const s=simulate();s.begin();
  if(mode==='cancel')s.action('cancel');
  if(mode==='lock')s.locked=true;
  if(mode==='lockComplete')s.lockComplete();
  if(mode==='disable')s.enable(false);
  if(mode==='invalid'){s.action('copy:0,0,1180,2556');assert.equal(s.returns.length,1);s.action('cancel')}
  if(mode.startsWith('late')){
    s.title='Snip:2:ocr:0,0,500,300';s.tick(100);assert.equal(s.ocr.length,1);
    if(mode==='lateLock')s.locked=true;
    else s.title='Snip:3:cancel';
  }
  s.tick(600);assert(!s.visible);assert.equal(s.displayed,null);noExport(s);
}
for(const opts of [{allowed:false},{profileAllowed:false},{available:false},{snapshotKind:'nil'},{snapshotKind:'other'},{backing:'unknown'}]){
  const s=simulate(opts);s.begin();noExport(s);
  assert.equal(s.displayed,null);assert(s.toast);
  assert.equal(s.captures,opts.allowed===false||opts.profileAllowed===false||opts.available===false?0:1);
}
for(const opts of [{vision:false},{vision:'failed'},{lines:[]},{lines:['  ']}]){
  const s=simulate(opts);s.begin();const original=s.displayed;
  s.action('ocr:20,30,101,202');noExport(s);
  assert(s.visible);assert.equal(s.displayed,original);assert.equal(s.returns.length,1);
  s.action('copy:21,30,80,75');assert.equal(s.writes.length,1);assert.equal(s.captures,1);
}
{
  const off=simulate();off.enable(false);assert.equal(off.press(),57);assert.equal(off.captures,0);
  const locked=simulate();locked.locked=true;assert.equal(locked.press(),57);assert.equal(locked.captures,0);
  const old=simulate();old.open=true;old.native=false;old.change();old.tick(300);
  assert.equal(old.reads,0);assert(!old.visible);assert.equal(old.triple(),43);
  assert.equal(old.captures,0);old.begin();assert.equal(old.captures,1);
}
const trigger='三按側鍵 / Triple-click';
const action='動作按鈕 / Action Button';
assert.equal(pkg.name,'Screen Snip');
assert.deepEqual(pkg.prefs.filter(p=>p.kind!=='note').map(p=>p.key),['language','trigger','captureMode','scrollOverlays','frameStyle','pinGesture','pinStyle','saveSound','translateEngine','askTranslateTarget','translateTarget','googleCloudKey','deeplKey','deepseekKey','azureKey','azureRegion','openAIKey']);
const captureMode=pkg.prefs.find(p=>p.key==='captureMode');
assert.deepEqual(captureMode.options,['區域 / Region','全螢幕 / Full screen','長截圖 / Scroll']);
assert.equal(captureMode.default,captureMode.options[0]);
for(const via of [undefined,trigger,action,camera]){
  const s=simulate({trigger:via,model:'iPhone17,3'});
  for(const mode of [undefined,'obsolete',...captureMode.options]){
    s.captureMode=mode;s.change();
    const count=s.captures;
    if(via===camera)s.clickCamera();else if(via===action)s.hold();else if(via)s.triple();else s.press();
    s.tick(400);
    assert(s.visible);assert.equal(s.nativeCamera.length+s.systemHolds+s.systemTriples+s.stock,0);
    if(mode===captureMode.options[2]){
      assert(s.html.includes('data-direct="yes"'));assert.equal(s.captures,count);
      s.title='Scroll:1:cancel';s.tick(120);
    } else {
      assert.equal(s.captures,count+1);
      assert(s.html.includes('data-full="'+(mode===captureMode.options[1]?'yes':'no')+'"'));
      s.action('cancel');
    }
    assert(!s.visible);noExport(s);
  }
}
console.log('PASS four triggers, live default mode changes, zero initial scroll captures');
assert.equal(pkg.prefs.find(p=>p.key==='translateEngine').default,'Google Translate');
assert.equal(pkg.prefs.find(p=>p.key==='googleCloudKey').default,'');
assert.deepEqual(pkg.prefs.find(p=>p.key==='trigger').options,['截圖鍵 / Screenshot',trigger,action,camera]);
assert.equal(pkg.prefs.find(p=>p.key==='trigger').default,'截圖鍵 / Screenshot');
for(const model of ['iPhone16,1','iPhone16,2','iPhone17,3','']){
  const s=simulate({model});
  assert(!s.hook['performActionsForButtonDown:']&&!s.hook['performActionsForButtonUp:']);
  assert.equal(s.hold(),72);
  s.trigger=trigger;s.change();assert.equal(s.hold(),72);
  s.trigger=action;s.change();assert.equal(s.press(),57);assert.equal(s.triple(),43);
  assert.equal(s.captures,0);
  s.hold();s.tick(350);s.hold();assert.equal(s.captures,1);assert.equal(s.systemHolds,2);
  assert(s.visible);assert(s.log.some(v=>v.includes('已接手動作按鈕長按')));
  s.action('copy:15,27,411,272');assert.equal(s.writes[0].data.width,411);
  assert.equal(s.photos.length,0);
}
for(const event of ['iPhone15,4','iPhone15,5','iPhone14,6','iPad16,1','missing','locked','sos','disabled','unknown','guided','denied','failure']){
  const s=simulate({trigger:action,model:event.startsWith('iP')?event:undefined,
    actionAvailable:event!=='missing',allowed:event!=='denied',available:event!=='failure'});
  if(event==='disabled')s.enable(false);
  if(event==='unknown')s.guided=null;
  if(['locked','sos','guided'].includes(event))s[event]=true;
  if(event.startsWith('iP'))assert(s.log.some(l=>l.includes('此機型沒有動作按鈕')));
  if(event==='missing')assert(s.log.some(l=>l.includes('系統未提供對應事件')));
  assert.equal(s.hold(),72,event);assert.equal(s.systemHolds,1);assert.equal(s.captures,0);noExport(s);
  assert.equal(s.press(),57);assert.equal(s.triple(),43);
}
console.log('PASS Action hold, unsupported hardware, missing events, trigger isolation, lock, Guided Access and policy');
assert.equal(pkg.prefs.find(p=>p.key==='saveSound').default,true);
{
  const legacy=simulate({trigger:'連按三下側邊鍵'});
  assert.equal(legacy.press(),57);legacy.triple();assert.equal(legacy.captures,1);
}
for(const three of ['action','gesture']){
  const s=simulate({trigger,three});
  assert.equal(s.press(),57);assert.equal(s.captures,0);
  if(three==='gesture'){assert.equal(s.triple(1),43);assert.equal(s.captures,0)}
  const count=s.systemTriples;
  s.triple();s.tick(400);assert.equal(s.captures,1);assert(s.visible);
  s.triple();assert.equal(s.systemTriples,count);assert.equal(s.captures,1);
  s.action('copy:13,17,345,126');assert.equal(s.writes.length,1);assert.equal(s.reads,0);
  s.trigger='取代原生截圖';s.change();assert.equal(s.triple(),43);
  s.begin();assert.equal(s.stock,1);assert.equal(s.captures,2);
}
for(const key of ['guided','locked','sos','disabled','unknown','missing','failure']){
  const s=simulate({trigger,three:key==='missing'?'missing':'action',available:key!=='failure'});
  if(key==='disabled')s.enable(false);
  else if(key==='unknown')s.guided=null;
  else s[key]=true;
  assert.equal(s.triple(),43,key);assert.equal(s.systemTriples,1);
  assert.equal(s.captures,0);noExport(s);
}
console.log('PASS 0.4.2: exclusive side triple or screenshot, stock screenshot preserved, guided access, locked, disabled, SOS and unavailable actions pass through');
for(const renderer of ['absent','nil','silent','throw'])for(const png of ['nil','empty','throw']){
  for(const tiff of [true,false]){
    const s=simulate({renderer,png,tiff,jpeg:true,backing:'ss'});
    s.begin();s.action('copy:900,2400,279,156');
    const tries=tiff?['PNG','TIFF']:['PNG','TIFF','JPEG'];
    assert.deepEqual(s.attempts,[...tries,...tries]);
    assert.deepEqual(s.writes[0].data.first,[900,2400]);assert.deepEqual(s.writes[0].data.last,[1178,2555]);
  }
}
for(const action of ['copy','share','ocr','translate','save','both']){
  const s=simulate({renderer:'ok',ignoreCrop:true});s.begin();
  s.action(action+':100,20,50,45');noExport(s);
  assert(s.visible);assert.match(s.returns[0],/無法裁切/);
}
{
  const s=simulate({renderer:'ok',ratio:2/3,rotate:true,backing:'sdr'});s.begin();
  assert.equal(s.orientation,6);assert.match(s.html,/const \[W,H\]=\[786,1704\]/);
  s.action('copy:20,40,200,100');
  assert.deepEqual(s.draws[1],[-20,-40,786,1704]);
  assert.deepEqual(s.writes[0].data.first,[20,40]);assert.deepEqual(s.writes[0].data.last,[219,139]);
}
// No stock capture, native auto-save path, Photos reads, or interception of
// system saves. Only the presentation-only selector may send a saved image.
assert(!/performTakeScreenshotAction\(|_sendEnvironmentDescription(?!:withCompletion:)|savingImageToPhotos|_saveImageToPhotoLibrary|PHAsset\.fetch|requestImageDataForAsset/.test(pkg.script));
console.log('PASS frozen frame, region/full exports, copy & share crop identity, text-only Vision, no implicit Photos writes, policy/lock/cancel/gesture gates, rotation and fallback images');
for(const action of ['save','both'])for(const full of [false,true]){
  const s=simulate({renderer:'ok',backing:'ss',photoStatus:full?4:3});
  s.begin();const frozen=s.displayed;
  const rect=full?'0,0,1179,2556':'81,103,413,165';
  s.action(action+':'+rect);
  assert.equal(s.photos.length,1,s.log.join('\n'));
  const stored=s.photos[0];
  assert.equal(s.writes.length,Number(action==='both'));
  if(action==='both')assert.equal(s.writes[0],stored);
  if(full)assert.equal(stored,frozen);
  else {
    assert.notEqual(stored,frozen);assert.deepEqual(stored.data.first,[81,103]);
    assert.deepEqual(stored.data.last,[493,267]);
    assert.deepEqual([stored.data.width,stored.data.height],[413,165]);
  }
  assert.deepEqual(s.permissions,[1]);
  assert.equal(s.stock+s.shares.length+s.ocr.length+s.reads,0);
  assert.equal(s.captures,1);
  assert.equal(s.toast,action==='save'?'已儲存到照片':'已儲存並複製');
  s.photoDone();s.tick(600);assert.equal(s.photos.length,1);
}
for(const status of [1,2]){
  const s=simulate({photoStatus:status});s.begin();s.action('both:11,13,233,145');
  assert.equal(s.writes.length,1);assert.equal(s.photos.length+s.shares.length,0);
  assert.match(s.returns.at(-1),/已複製，沒有新增照片權限/);assert(s.displayed);
}
for(const options of [{classesAvailable:false},{photoResult:'unsupported'},{photoStatus:0}]){
  const s=simulate(options);s.begin();s.action('both:4,10,235,107');s.tick(1200);
  assert.equal(s.photos.length,0);assert.equal(s.shares.length,1);assert.equal(s.shares[0],s.writes[0]);
  assert.deepEqual(s.shares[0].data.first,[4,10]);assert.equal(s.shares[0].data.width,235);
  assert(!s.toast);assert(s.returns.some(code=>code.includes('請選「儲存影像」')));
}
for(const photoResult of ['error','throw','pending']){
  const s=simulate({photoResult});s.begin();s.action('both:4,10,235,107');
  if(photoResult==='pending'){
    s.action('both:0,0,1179,2556');
    assert.equal(s.photos.length,1);assert.equal(s.writes.length,1);assert(!s.toast);
    s.tick(20200);
    assert(!s.displayed);assert.match(s.toast,/已複製，請到照片確認儲存結果/);
    s.photoDone();s.tick(100);assert(!s.log.some(line=>line.includes('已儲存')));
    continue;
  }
  assert(s.displayed);assert(!s.toast);assert.match(s.returns.at(-1),/已複製/);
  assert(!s.log.some(line=>line.includes('已儲存')));
}
{
  const s=simulate({copyFailed:true});s.begin();s.action('both:24,30,210,210');
  assert.equal(s.photos.length,1);assert.equal(s.writes.length,0);assert.equal(s.toast,'已儲存，複製失敗');
  const late=simulate({photoResult:'pending'});late.begin();late.action('save:12,14,100,104');
  late.locked=true;late.tick(100);late.photoDone();late.tick(1000);assert(!late.visible);assert(!late.toast);
  for(const event of ['lock','cancel']){
    const q=simulate();q.begin();q.title='Snip:2:both:10,10,120,120';q.tick(55);
    if(event==='lock')q.locked=true;
    else q.title='Snip:3:cancel';
    q.tick(500);noExport(q);assert(!q.visible);
  }
}
for(const material of ['glass','blur']){
  const s=simulate({renderer:'ok',material});s.begin();
  assert.match(s.html,/data-tools="native"/);
  assert.equal(s.panels.length,2);assert.equal(s.buttons.length,12);
  assert(s.panels.every(p=>p.effect===material));
  assert.deepEqual(s.panels[0].frame,[75,60,243,54]);
  assert(s.panels[1].hidden);assert(s.animations.length>0);
  s.action('layout:0,0,393,852,75,60,243,54,10,532,370,64,0,0');
  assert.deepEqual(s.panels[1].frame,[10,532,370,64]);assert(!s.panels[1].hidden);
  for(const b of s.buttons)assert(b.frame[2]>=44&&b.frame[3]>=44);
  for(const id of [1,2,3,5,6,7,8,9,10,11,12])s.buttons[id-1].tap();
  assert.deepEqual(s.returns,['region','full','long','reset','share','pin','ocr','translate','copy','save','both'].map(id=>'window.tool("'+id+'")'));
  s.action('layout:0,0,393,852,75,60,243,54,37,532,318,118,0,0');
  for(const b of s.buttons.slice(4))assert(b.frame[2]>=44 && b.frame[0]+b.frame[2]<=313);
  s.action('layout:0,0,393,852,0,0,0,0,0,0,0,0,0,0');
  assert(s.panels.every(p=>p.hidden));const count=s.animations.length;
  s.action('layout:0,0,393,852,75,60,243,54,20,532,326,64,1,1');
  assert.equal(s.animations.length,count);assert(s.buttons[4].hidden);
  s.buttons[3].tap();assert(!s.visible);noExport(s);
}
console.log('PASS 0.3.1: native glass/blur, explicit Photos writes, exact crop and clipboard identity, denied/unsupported/failed/pending saves, lock, cancel and duplicate taps');

// The browser suite supplies real PNG pixels. Keep this suite dependency-free
// by modeling NSData and the decoded layer with a dimensioned sentinel.
const ink='iVBORw0KGgoA'+'a'.repeat(14000);
function layer(encoded){
  return encoded===ink?{width:318,height:133,ink:'layer'}:null;
}
const packet='both:31,75,318,133:'+ink;
for(const renderer of ['ok','absent']){
  const s=simulate({renderer,decodeInk:layer,classesAvailable:renderer==='ok'});
  s.begin();noExport(s);
  if(renderer==='ok'){
    s.post('1:'+packet,{});noExport(s);
    s.post('1:'+packet,undefined,{});noExport(s);
    s.post('2:'+packet);s.post('2:'+packet);
  }else{
    assert(!s.handler);
    const chunked=packet.replace('both','copy');
    s.action('ink:2:0:'+chunked.length+':'+chunked.slice(0,12288));noExport(s);
    assert.equal(s.returns.at(-1),'window.nextInk(2,12288)');
    s.action('ink:2:12288:'+chunked.length+':'+chunked.slice(12288));
    assert.deepEqual(s.inkMatrix,[1,0,0,1,31,2348]);
  }
  s.tick(500);
  assert(!s.handler);assert.equal(s.photos.length,Number(renderer==='ok'));
  assert.equal(s.writes.length,1);
  if(renderer==='ok')assert.equal(s.photos[0],s.writes[0]);
  assert.deepEqual(s.writes[0].data.first,[31,75]);assert.equal(s.writes[0].data.ink,'layer');
  assert.equal(s.captures,1);
}
for(const body of ['1:'+packet.replace('318','319'),'2:both:31,75,318,133:garbage','3:'+packet.slice(0,-4)]){
  const s=simulate({renderer:'ok',decodeInk:layer});
  s.begin();s.post(body);s.tick(300);noExport(s);
  assert(s.visible);assert.match(s.returns.at(-1),/resumeEditor/);
}
{
  const s=simulate({renderer:'ok',decodeInk:layer,failOverlay:true});
  s.begin();s.post('1:'+packet);s.tick(300);noExport(s);
  assert.match(s.returns.at(-1),/無法合併標註/);
  s.action('ink:5:12288:'+packet.length+':'+packet.slice(12288));
  assert.match(s.returns.at(-1),/標註資料不完整/);noExport(s);
}
for(const lock of [true,false]){
  const s=simulate({renderer:'ok',decodeInk:layer});
  s.begin();s.post('1:'+packet);
  if(lock)s.lockComplete();else s.title='Snip:5:cancel';
  s.tick(500);noExport(s);assert(!s.visible);assert(!s.handler);
}
console.log('PASS 0.4.0: UIKit and Core Image compositing, chunk transfer, cancellation, malformed input and failed overlays never export a bare crop');

// Successful Photos completion is the only trigger for sound and preview.
for(const action of ['save','both'])for(const full of [true,false]){
  const s=simulate({renderer:'ok',photoResult:'pending',material:'glass',locale:'en-US',nativeMarkup:'nav'});
  s.begin();const frozen=s.displayed;
  const rect=full?'0,0,1179,2556':'25,71,358,109';
  s.action(action+':'+rect);
  const image=s.photos[0];
  assert(image);assert.equal(s.sounds.length,0);assert(!s.thumbnail);
  s.photoDone();s.photoDone();s.tick(400);
  assert.deepEqual(s.sounds,['screenshot']);
  assert.equal(s.photos.length,1);assert.equal(s.thumbnail,image);
  assert.equal(s.edits.length,0);assert.equal(s.captures,1);assert(!s.handler);
  assert.equal(image===frozen,full);
  if(action==='both')assert.equal(s.writes[0],image);
  assert.deepEqual(image.data.first,full?[0,0]:[25,71]);
  const [x,y,w,h]=s.windowFrame;
  assert(x>=0&&x<50&&w<170&&y>500&&y+h<=852);
  assert.equal(s.gesture('HomeGesture'),true);
  const button=s.buttons.at(-1);
  assert.match(button.label,/Open in iOS Markup/);
  assert.equal(button.swipe.direction,2);
  button.tap();button.tap();s.tick(100);
  assert.equal(s.markupImage,image);assert(s.editable);s.markupClose.tap();
  assert.equal(s.edits.length,0);assert.equal(s.sounds.length,1);
  assert.equal(s.captures,1);assert.equal(s.photos.length,1);
  assert(!s.visible);
}
for(const action of ['copy','share','ocr','cancel']){
  const s=simulate({material:'glass',saveSound:true});
  s.begin();s.action(action==='cancel'?action:action+':25,71,358,109');
  assert.equal(s.sounds.length+s.edits.length+s.photos.length,0);assert(!s.thumbnail);
}
for(const args of [{photoStatus:2},{photoResult:'pending'},{photoResult:'error'},{photoResult:'unsupported'},
  {photoResult:'throw'},{classesAvailable:false}]){
  const s=simulate({material:'glass',...args});s.begin();s.action('both:30,10,260,83');s.tick(22000);
  if(args.photoResult==='pending')s.photoDone();
  assert.equal(s.sounds.length+s.edits.length,0);assert(!s.thumbnail);
}
for(const args of [{saveSound:false},{systemSound:'missing'},{systemSound:'error'},{copyFailed:true}]){
  const s=simulate({material:'glass',...args});s.begin();s.action('both:10,30,210,331');
  assert.equal(s.thumbnail,s.photos[0]);assert(s.thumbnail);
  assert.deepEqual(s.sounds,args.copyFailed?['screenshot']:args.systemSound==='missing'?[1108]:[]);
}
for(const event of ['swipe','timeout','lock','turn','disable','new','stock','unavailable']){
  const s=simulate({material:'glass',editor:event!=='unavailable'});
  s.begin();s.action('save:10,20,146,270');
  const button=s.buttons.at(-1);
  if(event==='swipe')button.swipe.fire();
  if(event==='lock')s.lockComplete();
  if(event==='turn')s.screen=[0,0,852,393];
  if(event==='disable')s.enable(false);
  if(event==='new')s.press();
  if(event==='stock'){s.trigger=trigger;s.change();assert.equal(s.press(),57)}
  if(event==='unavailable'){button.tap();s.tick(50);assert.match(s.toast,/無法開啟系統編輯器/)}
  s.tick(event==='timeout'?6000:400);
  button.tap();
  assert.equal(s.edits.length,0);assert.equal(s.photos.length,1);assert.equal(s.sounds.length,1);
  assert.equal(s.captures,event==='new'?2:1);
  if(event!=='new'&&event!=='unavailable')assert(!s.visible,event);
}
{
  const s=simulate({material:'glass',trigger,saveSound:true});
  assert.equal(s.press(),57);assert.equal(s.sounds.length,0);assert.equal(s.photos.length,0);
  s.saveSound=false;s.change();s.triple();s.tick(200);s.action('save:4,5,66,99');
  assert.equal(s.photos.length,1);assert.equal(s.sounds.length,0);
  s.saveSound=true;s.change();s.triple();s.tick(200);s.action('save:4,5,66,99');
  assert.equal(s.sounds.length,1);
}
{
const s=simulate({renderer:'ok',material:'glass',decodeInk:layer,presentation:'direct'});
  s.begin();s.post('1:'+packet);s.tick(450);
  assert.equal(s.edits[0].data.ink,'layer');
  assert.equal(s.edits[0],s.photos[0]);assert.equal(s.edits[0],s.writes[0]);
}
console.log('PASS save sound, local thumbnail compatibility, swipe, lock, timeout and stock action isolation');

// Reproduce the device log. The system window really appeared in 0.4.4, but
// only after tapping a local thumbnail. It must now start once at save time.
for(const action of ['save','both'])for(const windowDelay of [0,160,620]){
  const s=simulate({renderer:'ok',material:'glass',nativeMarkup:'nav',presentation:'direct',
    photoResult:'pending',windowDelay});
  s.begin();s.action(action+':25,71,563,474');
  assert.equal(s.edits.length,0);assert(!s.thumbnail);
  s.photoDone();s.photoDone();s.tick(260);
  assert.deepEqual(s.edits,[s.photos[0]]);
  assert.equal(s.sent,s.env);assert.equal(s.sent.image,s.photos[0]);
  assert.equal(s.skipSound,true);assert.equal(s.autosave,false);
  assert.equal(s.mode,s.preheated);assert.equal(s.mode,17);
  s.tick(2600);
  assert(s.log.some(x=>x.includes('系統預覽已顯示')),s.log.join('\n'));
  assert(!s.markupImage && !s.thumbnail && !s.spinners);
  assert.equal(s.captures,1);assert.equal(s.photos.length,1);
  assert.equal(s.sounds.length,1);assert(!s.visible);
}
for(const action of ['share','copy','ocr','cancel']){
  const s=simulate({renderer:'ok',material:'glass',presentation:'direct'});
  s.begin();s.action(action==='cancel'?action:action+':25,71,276,250');
  assert.equal(s.edits.length+s.sounds.length+s.photos.length,0);
}
for(const nativeMarkup of ['nav','builtIn','exportError','blank','empty']){
  const s=simulate({renderer:'ok',material:'glass',nativeMarkup,language:'English',
    presentation:'direct',windowDelay:null});
  s.begin();s.action('save:25,71,679,559');s.tick(1000);
  assert.equal(s.edits.length,1);assert.equal(s.thumbnail,s.photos[0]);
  const button=s.buttons.at(-1);button.tap();button.tap();
  assert.equal(s.markupImage,s.photos[0],s.log.join('\n'));
  assert.equal(s.edits.length,1);assert(!s.spinners);
  assert.deepEqual(s.markupImage.data.first,[25,71]);
  assert.equal(s.markupImage.data.width,679);assert.equal(s.markupImage.data.height,559);
  assert.equal(s.sounds.length,1);assert(!s.shares.length);
  if(nativeMarkup==='blank'||nativeMarkup==='empty'){
    s.tick(3200);assert.match(s.toast,/Editor unavailable/);assert(!s.editable);continue;
  }
  s.tick(120);
  assert(s.editable);assert.equal(s.toolbarHidden,false);
  assert.equal(!!s.navigation,nativeMarkup!=='builtIn');
  assert(s.visible);assert.equal(s.windowLevel,0);
  s.markupShare.tap();s.markupShare.tap();
  assert.equal(s.embedSource,false);
  if(nativeMarkup==='exportError'){
    assert.equal(s.shares.length,0);assert.match(s.navTitle,/Cannot export/);
  }else{
    assert.equal(s.shares.length,1);assert(s.shares[0].data.extraMarkup);
    assert.deepEqual(s.shares[0].data.first,[25,71]);
  }
  s.markupClose.tap();assert(!s.visible);
  assert.equal(s.captures,1);assert.equal(s.photos.length,1);assert.equal(s.reads,0);
}
for(const event of ['lock','disable','next']){
  const s=simulate({renderer:'ok',material:'glass',presentation:'direct',windowDelay:null});
  s.begin();s.action('save:25,71,276,250');
  if(event==='disable')s.enable(false);
  else if(event==='next')s.press();
  else s.lockComplete();
  s.tick(2100);
  assert(!s.thumbnail && !s.markupImage);
  assert.equal(s.edits.length,1);assert.equal(s.visible,event==='next');
  assert.equal(s.photos.length,1);assert.equal(s.sounds.length,1);
}
{
  const s=simulate({renderer:'ok',material:'glass',presentation:'direct',nativeMarkup:'nav',windowDelay:1300});
  s.begin();s.action('save:25,71,563,474');s.tick(850);
  const button=s.buttons.at(-1);
  assert(s.visible && s.thumbnail && !s.systemVisible);
  s.tick(500);button.tap();
  assert(s.systemVisible && !s.visible && !s.markupImage);
  assert.equal(s.edits.length,1);assert.equal(s.photos.length,1);assert.equal(s.captures,1);
}
console.log('PASS 0.5.0 single system preview after save, no second capture, silent system fallback and immediate Markup');
