// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

const title='First-pass subtitle';
const caption='.tubelens-speech-caption';
const button='.tubelens-speech-toggle';

async function fixture(browser,build,{short,delayed,longRecording=false,localSeek=false,start=true}){
  const page=await browser.newPage({offline:true});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:
    '<div id="movie_player" style="width:640px;height:360px;position:relative"><video></video></div>'}));
  await page.goto('https://www.youtube.com'+(short?'/shorts/fixture':'/watch?v=fixture'));
  await page.addScriptTag({path:path.join(__dirname,'..',build,'speech-capture.js')});
  await page.evaluate(({delayed,title,longRecording,localSeek})=>{
    const video=document.querySelector('video');
    const media={time:0,paused:false,seeking:false,ended:false};
    const calls={start:0,chunk:0,stop:0,finish:0,close:0};
    let output=-1,processor,bufferFail;
    const requestsAt=[], localSeeks=[];
    const duration=longRecording?45:5.376;
    const emit=name=>video.dispatchEvent(new Event(name));
    Object.defineProperties(video,{
      currentTime:{get:()=>media.time,set:value=>{media.time=value;}},
      duration:{value:duration},
      seekable:{value:{length:1,start:()=>0,end:()=>duration}},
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
        inputTime:()=>longRecording?media.time:5.376,outputTime:()=>output,
        finish:()=>{calls.finish++;},close:()=>{calls.close++;},
        seekTo(position){
          if(!localSeek)return false;
          localSeeks.push(position);
          output=position;
          return true;
        }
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
        requestsAt.push(media.time);
        if(window.problem)return window.problem;
        return {ok:true,translations:[localSeek?title+' '+calls.chunk:title],segments:[{speaker:'',start:.25,end:1.3}]};
      }
    });
    speech.sync(prefs,'fixture');
    const time=value=>{
      video.currentTime=value;
      emit('timeupdate');
    };
    window.fixture={
      calls,media,time,requestsAt,localSeeks,watched:()=>output,
      feed(firstPass=false){
        const data=new Float32Array(2048).fill(.25);
        for(let i=0;i<42;i++){
          if(firstPass)time(5.35*(i+1)/42);
          processor?.onaudioprocess?.({inputBuffer:{getChannelData:()=>data}});
        }
      },
      playCachedRange(from,to){
        const data=new Float32Array(2048).fill(.25);
        const count=Math.floor((to-from)/.128+1e-8);
        for(let i=1;i<=count;i++){
          const at=from+i*.128;
          time(at);
          processor?.onaudioprocess?.({playbackTime:at,inputBuffer:{getChannelData:()=>data}});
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
        if(localSeek&&media.time!==value)emit('seeking'); // Async seeking fired for the capture restoration.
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
  },{delayed,title,longRecording,localSeek});
  if(start){
    await page.locator(button).click();
    await page.waitForSelector('.tubelens-speech-active');
  }
  return {page,errors};
}

async function assertCaption(page,text=title){
  await page.waitForFunction(([selector,expected])=>document.querySelector(selector)?.textContent===expected,[caption,text]);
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
    for(const delayed of [true,false]){
      await t.test(build+' manual rewind reuses timeline captions in '+(delayed?'delayed':'direct')+' playback',async t=>{
        const {page,errors}=await fixture(browser,build,{short:false,delayed});
        t.after(()=>page.close());
        await page.evaluate(delayed=>{
          if(delayed)fixture.output(.6);
          fixture.feed(true);
        },delayed);
        await assertCaption(page);
        await page.evaluate(delayed=>{
          if(delayed)fixture.output(4.8);
          fixture.time(4.8);
          fixture.seek(.6);
        },delayed);
        await assertCaption(page);
        assert.equal(await page.locator(button).getAttribute('aria-pressed'),'true');
        assert.equal(await page.evaluate(()=>fixture.calls.close),delayed?1:0);

        // Two passes together carry enough audio to trigger a new request if
        // already translated playback is accidentally fed to recognition.
        for(let i=0;i<2;i++){
          await page.evaluate(()=>fixture.playCachedRange(.6,4.2));
          await page.waitForFunction(selector=>!document.querySelector(selector),caption);
          assert.equal(await page.evaluate(()=>fixture.calls.chunk),1);
          await page.evaluate(()=>fixture.seek(.6));
          await assertCaption(page);
        }
        await assertSilentNavigation(page);
        assert.deepEqual(errors,[]);
      });
    }
    for(const delayed of [true,false]){
      await t.test(build+' manual rewind resumes recognition only after cached coverage in '+(delayed?'delayed':'direct')+' playback',async t=>{
        const {page,errors}=await fixture(browser,build,{short:false,delayed,longRecording:true});
        t.after(()=>page.close());
        const packet=42*.128;
        const coveredUntil=3*packet;
        for(let i=0;i<3;i++){
          await page.evaluate(({i,packet,delayed})=>{
            if(delayed)fixture.output(i*packet+.6);
            fixture.playCachedRange(i*packet,(i+1)*packet);
          },{i,packet,delayed});
          await page.waitForFunction(count=>fixture.calls.chunk===count,i+1);
          await assertCaption(page);
        }

        const from=.6;
        const nearBoundary=from+120*.128;
        await page.evaluate(({from,delayed})=>{
          if(delayed)fixture.output(14);
          fixture.seek(from);
        },{from,delayed});
        await assertCaption(page);
        await page.evaluate(({from,nearBoundary})=>fixture.playCachedRange(from,nearBoundary),{from,nearBoundary});
        assert.equal(await page.evaluate(()=>fixture.calls.chunk),3);
        assert.equal(await page.locator(button).getAttribute('aria-pressed'),'true');

        await page.evaluate(nearBoundary=>fixture.playCachedRange(nearBoundary,23.8),nearBoundary);
        await page.waitForFunction(()=>fixture.calls.chunk===4);
        const {chunk}=await page.evaluate(()=>fixture.calls);
        const sentAt=await page.evaluate(()=>fixture.requestsAt.at(-1));
        assert.equal(chunk,4);
        assert.ok(sentAt>=coveredUntil+packet-.256,'Expected uncached audio, request at '+sentAt+'s');
        assert.deepEqual(errors,[]);
      });
    }
    await t.test(build+' repeated five-second source seeks preserve delayed playback and caption offsets',async t=>{
      const {page,errors}=await fixture(browser,build,{short:false,delayed:true,longRecording:true,localSeek:true});
      t.after(()=>page.close());
      const packet=42*.128;
      const watched=packet+.6; // Falls within the second packet's caption.
      const capture=4*packet;
      await page.evaluate(async({packet,watched})=>{
        for(let i=0;i<4;i++){
          fixture.output(i<2?-1:watched);
          fixture.playCachedRange(i*packet,(i+1)*packet);
          await Promise.resolve();
        }
      },{packet,watched});
      await page.waitForFunction(()=>fixture.calls.chunk===4,null,{timeout:2000});
      await assertCaption(page,title+' 2');
      for(let i=0;i<3;i++){
        await page.evaluate(target=>fixture.seek(target),watched-5);
        await assertCaption(page,title+' 1');
        await page.evaluate(target=>fixture.seek(target),watched);
        await assertCaption(page,title+' 2');
      }
      const result=await page.evaluate(()=>({calls:fixture.calls,localSeeks:fixture.localSeeks,
        mediaTime:fixture.media.time,watched:fixture.watched()}));
      assert.deepEqual(result.calls,{start:1,chunk:4,stop:0,finish:0,close:0});
      assert.equal(result.localSeeks.length,6);
      assert.ok(Math.abs(result.mediaTime-capture)<.07);
      assert.ok(Math.abs(result.watched-watched)<.07);
      await page.evaluate(({capture,packet})=>fixture.playCachedRange(capture,capture+packet),{capture,packet});
      await page.waitForFunction(()=>fixture.calls.chunk===5);
      assert.equal(await page.locator(button).getAttribute('aria-pressed'),'true');
      assert.deepEqual(errors,[]);
    });
    await t.test(build+' toggling TL preserves the viewed frame and already paid captions',async t=>{
      const {page,errors}=await fixture(browser,build,{short:false,delayed:true,longRecording:true});
      t.after(()=>page.close());
      await page.evaluate(()=>{fixture.output(.6);fixture.feed(true);});
      await assertCaption(page);
      await page.locator(button).click();
      assert.ok(Math.abs(await page.evaluate(()=>fixture.media.time)-.6)<.05);
      await page.locator(button).click();
      await page.waitForSelector('.tubelens-speech-active');
      await assertCaption(page);
      await page.evaluate(()=>fixture.playCachedRange(.6,4.9));
      assert.equal(await page.evaluate(()=>fixture.calls.chunk),1);
      assert.deepEqual(errors,[]);
    });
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
    await t.test(build+' creator caption choice is explicit and scoped to the video',async t=>{
      const {page,errors}=await fixture(browser,build,{short:false,delayed:false,start:false});
      t.after(()=>page.close());
      await page.addStyleTag({path:path.join(__dirname,'..',build,'content.css')});
      await page.evaluate(()=>{
        window.dialogs=[];
        window.allowVoice=false;
        window.creatorTrack=true;
        window.confirm=message=>{dialogs.push(message);return allowVoice;};
        const player=document.querySelector('#movie_player');
        const native=document.createElement('div'),translated=document.createElement('div');
        native.className='ytp-caption-window-container';
        translated.className='tubelens-pc-caption';
        player.append(native,translated);
        player.addEventListener('tubelens-pc-check-creator-cc',event=>{
          if(creatorTrack)event.preventDefault();
        });
      });
      const state=()=>page.evaluate(()=>({
        dialogs:dialogs.slice(),starts:fixture.calls.start,
        displayed:['.ytp-caption-window-container','.tubelens-pc-caption:not(.tubelens-speech-caption)']
          .map(selector=>getComputedStyle(document.querySelector(selector)).visibility)
      }));
      await page.locator(button).click();
      const rejected=await state();
      assert.equal(rejected.starts,0);
      assert.match(rejected.dialogs[0],/Cancel to keep creator captions/);
      assert.match(rejected.dialogs[0],/OpenAI API · gpt-6.3-astra/);
      assert.match(rejected.dialogs[0],/API use is billed separately/);
      assert.deepEqual(rejected.displayed,['visible','visible']);
      await page.evaluate(()=>{allowVoice=true;});
      await page.locator(button).click();
      await page.waitForSelector('.tubelens-speech-active');
      assert.deepEqual((await state()).displayed,['hidden','hidden']);
      await page.evaluate(()=>fixture.feed(true));
      await page.waitForFunction(()=>fixture.calls.chunk===1);
      await page.locator(button).click();
      assert.deepEqual((await state()).displayed,['visible','visible']);
      await page.locator(button).click();
      await page.waitForSelector('.tubelens-speech-active');
      assert.equal((await state()).dialogs.length,2);
      await page.evaluate(()=>{fixture.navigate();allowVoice=false;});
      await page.locator(button).click();
      assert.equal((await state()).dialogs.length,3);
      assert.equal((await state()).starts,2);
      assert.deepEqual(errors,[]);
    });
    await t.test(build+' late creator captions do not interrupt an authorized session',async t=>{
      const {page,errors}=await fixture(browser,build,{short:true,delayed:false});
      t.after(()=>page.close());
      await page.evaluate(()=>{
        document.querySelector('#movie_player').addEventListener('tubelens-pc-check-creator-cc',event=>event.preventDefault());
        fixture.feed(true);
      });
      await page.waitForFunction(()=>fixture.calls.chunk===1);
      assert.equal(await page.locator(button).getAttribute('aria-pressed'),'true');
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
