// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

const title='First-pass subtitle';
const caption='.tubelens-speech-caption';
const button='.tubelens-speech-toggle';

async function fixture(browser,build,{short,delayed}){
  const page=await browser.newPage({offline:true});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:
    '<div id="movie_player" style="width:640px;height:360px;position:relative"><video></video></div>'}));
  await page.goto('https://www.youtube.com'+(short?'/shorts/fixture':'/watch?v=fixture'));
  await page.addScriptTag({path:path.join(__dirname,'..',build,'speech-capture.js')});
  await page.evaluate(({delayed,title})=>{
    const video=document.querySelector('video');
    const media={time:0,paused:false,seeking:false,ended:false};
    const calls={start:0,chunk:0,stop:0,finish:0,close:0};
    let output=-1,processor,bufferFail;
    const emit=name=>video.dispatchEvent(new Event(name));
    Object.defineProperties(video,{
      currentTime:{get:()=>media.time,set:value=>{media.time=value;}},
      duration:{value:5.376},
      seekable:{value:{length:1,start:()=>0,end:()=>5.376}},
      paused:{get:()=>media.paused},
      seeking:{get:()=>media.seeking},
      ended:{get:()=>media.ended},
      currentSrc:{value:'fixture.mp4'}
    });
    video.pause=()=>{
      if(media.paused)return;
      media.paused=true;
      setTimeout(()=>emit('pause'),0);
    };
    video.play=async()=>{
      if(!media.paused)return;
      media.paused=false;
      setTimeout(()=>{emit('play');emit('playing');},0);
    };
    const track=new AudioContext().createMediaStreamDestination().stream.getAudioTracks()[0];
    video.captureStream=()=>new MediaStream([track.clone()]);
    window.confirm=()=>true;
    window.tubeLensBuffer=({fail})=>{
      bufferFail=fail;
      return {
        inputTime:()=>5.376,outputTime:()=>output,
        finish:()=>{calls.finish++;},close:()=>{calls.close++;}
      };
    };
    window.MediaStreamTrackProcessor=undefined;
    window.AudioContext=class {
      createMediaStreamSource(){return {connect(){},disconnect(){}};}
      createScriptProcessor(){return processor={connect(){},disconnect(){}};}
      async resume(){}
      async close(){}
    };
    const prefs={consent:true,delayVideo:delayed,target:'en',
      speech:{provider:'api',model:'gpt-6.3-astra'},textRoute:{provider:'chatgpt',model:'fixture'}};
    const identify=url=>({id:url.pathname.startsWith('/shorts/')?url.pathname.split('/')[2]:url.searchParams.get('v')});
    const speech=tubeLensSpeech({
      contextAlive:()=>true,clientLanguage:()=> 'en',page:identify,shortVideo:()=>video,
      sendToHost:async message=>{
        if(message.type==='speechStart')calls.start++;
        if(message.type==='speechStop')calls.stop++;
        return {ok:true};
      },
      requestTranslation:async()=>{
        calls.chunk++;
        if(window.problem)return window.problem;
        return {ok:true,translations:[title],segments:[{speaker:'',start:.25,end:1.3}]};
      }
    });
    speech.sync(prefs,'fixture');
    const time=value=>{
      video.currentTime=value;
      emit('timeupdate');
    };
    window.fixture={
      calls,media,time,
      feed(firstPass=false){
        const data=new Float32Array(2048).fill(.25);
        for(let i=0;i<42;i++){
          if(firstPass)time(5.35*(i+1)/42);
          processor?.onaudioprocess?.({inputBuffer:{getChannelData:()=>data}});
        }
      },
      output(value){output=value;},
      drained(){output=-1;bufferFail('ended');},
      end(){
        time(video.duration);
        media.paused=media.ended=true;
        emit('pause');emit('ended');
      },
      seek(value){
        media.ended=false;
        video.currentTime=value;
        media.seeking=true;
        emit('seeking');
        media.seeking=false;
        emit('seeked');emit('timeupdate');
      },
      async play(){await video.play();},
      navigate(){
        const next=location.pathname.startsWith('/shorts/')?'/shorts/another':'/watch?v=another';
        history.pushState({},'',next);
        speech.sync(prefs,'another');
      }
    };
  },{delayed,title});
  await page.locator(button).click();
  await page.waitForSelector('.tubelens-speech-active');
  return {page,errors};
}

async function assertCaption(page){
  await page.waitForFunction(([selector,text])=>document.querySelector(selector)?.textContent===text,[caption,title]);
}

async function assertSilentNavigation(page){
  await page.evaluate(()=>{fixture.navigate();fixture.seek(0);fixture.time(.6);fixture.feed();});
  assert.equal(await page.locator(button).getAttribute('aria-pressed'),'false');
  assert.deepEqual(await page.locator(caption).allTextContents(),[]);
  const {start,chunk}=await page.evaluate(()=>fixture.calls);
  assert.deepEqual({start,chunk},{start:1,chunk:1});
}

test('speech loops reuse the current video subtitles without sending audio again',{timeout:45000},async t=>{
  const browser=await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,
    args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
  t.after(()=>browser.close());
  for(const build of ['extension','firefox']){
    for(const short of [true,false]){
      for(const delayed of [true,false]){
        await t.test(build+' '+(short?'Shorts':'watch')+' '+(delayed?'delayed':'direct'),async t=>{
          const {page,errors}=await fixture(browser,build,{short,delayed});
          t.after(()=>page.close());
          await page.evaluate(async({short,delayed})=>{
            fixture.feed(true);
            if(delayed)fixture.output(.6);
            if(!short)fixture.end();
            fixture.seek(0); // Shorts native looping can seek without pause or ended.
            if(!short&&!delayed)await fixture.play();
          },{short,delayed});
          if(delayed){
            await page.waitForFunction(()=>fixture.calls.finish===1);
            assert.equal(await page.evaluate(()=>fixture.media.paused),true);
            await assertCaption(page); // The delayed copy still presents the first pass.
            await page.evaluate(()=>fixture.drained());
            await page.waitForFunction(()=>!fixture.media.paused);
          }else{
            assert.equal(await page.evaluate(()=>fixture.calls.finish),0);
          }
          await page.evaluate(()=>{fixture.time(.6);fixture.feed();});
          await assertCaption(page);
          await page.evaluate(()=>fixture.time(2));
          await page.waitForFunction(selector=>!document.querySelector(selector),caption);
          await page.evaluate(()=>{fixture.time(5.35);fixture.seek(0);fixture.time(.6);fixture.feed();});
          await assertCaption(page);
          assert.equal(await page.locator(button).getAttribute('aria-pressed'),'true');
          await assertSilentNavigation(page);
          assert.deepEqual(errors,[]);
        });
      }
    }
    await t.test(build+' terminal quota failure returns to the watched frame without retry',async t=>{
      const {page,errors}=await fixture(browser,build,{short:false,delayed:true});
      t.after(()=>page.close());
      await page.evaluate(()=>{
        window.problem={ok:false,error:'quota_exhausted'};
        fixture.output(1.3);fixture.feed(true);
      });
      await page.waitForFunction(()=>fixture.calls.stop===1);
      assert.ok(Math.abs(await page.evaluate(()=>fixture.media.time)-1.3)<.05);
      assert.equal(await page.evaluate(()=>fixture.calls.chunk),1);
      assert.deepEqual(errors,[]);
    });
    await t.test(build+' ordinary delayed seek shows a notice',async t=>{
      const {page,errors}=await fixture(browser,build,{short:true,delayed:true});
      t.after(()=>page.close());
      await page.evaluate(()=>{fixture.time(2.6);fixture.seek(1);});
      assert.equal(await page.locator(button).getAttribute('aria-pressed'),'false');
      assert.match(await page.locator(caption).textContent(),/Playback position changed/);
      assert.deepEqual(await page.evaluate(()=>fixture.calls),{start:1,chunk:0,stop:1,finish:0,close:1});
      assert.deepEqual(errors,[]);
    });
    await t.test(build+' autoplay next during the delayed tail stops silently',async t=>{
      const {page,errors}=await fixture(browser,build,{short:false,delayed:true});
      t.after(()=>page.close());
      await page.evaluate(()=>{fixture.feed(true);fixture.output(.6);fixture.end();});
      await page.waitForFunction(()=>fixture.calls.finish===1);
      await assertCaption(page);
      await assertSilentNavigation(page);
      assert.deepEqual(errors,[]);
    });
  }
});
