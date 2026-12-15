import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,copyFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const res=new URL('../app/src/main/res/',import.meta.url);
const java=new URL('../app/src/main/java/kr/tubelens/player/',import.meta.url);
const codes=['ko','en','ja','zh-Hans','zh-Hant','es','pt','de','fr','ru','it','tr','ar','vi','id','hi','th'];
const qualifiers={'en':'values','zh-Hans':'values-b+zh+Hans','zh-Hant':'values-b+zh+Hant','id':'values-in'};
const resource=(code,file='lens_strings.xml')=>new Map(Array.from(readFileSync(new URL(
  (qualifiers[code]||'values-'+code)+'/'+file,res),'utf8')
  .matchAll(/<string name="([^"]+)">([^<]+)<\/string>/g),m=>m.slice(1)));
const placeholders=text=>Array.from(text.matchAll(/%\d+\$[ds]/g),m=>m[0]).sort();

test('every display language includes settings, consent text and its formatting arguments',()=>{
  const en=resource('en');
  assert.ok(en.size>=90);
  for(const code of codes){
    const localized=resource(code);
    assert.deepEqual(Array.from(localized.keys()).sort(),Array.from(en.keys()).sort(),code);
    for(const [key,value] of en){
      assert.deepEqual(placeholders(localized.get(key)),placeholders(value),code+' '+key);
    }
    for(const key of ['lens_app_language','lens_system_language','lens_display_order','lens_translation_first','lens_original_first',
      'lens_prompt_tab','lens_prompt_field','lens_prompt_help','lens_prompt_example',
      'lens_prompt_privacy','lens_prompt_save','lens_prompt_reset','lens_prompt_saved']){
      assert.ok(localized.get(key),code+' '+key);
      if(code!=='en')assert.notEqual(localized.get(key),en.get(key),code+' '+key);
    }
    for(const key of ['lens_disclosure_content','lens_privacy_details','lens_service_notice']){
      assert.ok(localized.get(key).includes('\\n\\n'),code+' '+key);
      if(code!=='en')assert.notEqual(localized.get(key),en.get(key),code+' '+key);
    }
  }
});

test('provider disclosure and key controls are available in all display languages',()=>{
  const file='api_providers.xml';
  const en=resource('en',file);
  assert.equal(en.size,13);
  assert.equal(en.get('dist_api_get_key'),'Get API key');
  for(const code of codes){
    const localized=resource(code,file);
    assert.deepEqual([...localized.keys()].sort(),[...en.keys()].sort(),code);
    for(const [key,value] of en){
      assert.deepEqual(placeholders(localized.get(key)),placeholders(value),code+' '+key);
      if(code!=='en')assert.notEqual(localized.get(key),value,code+' '+key);
    }
  }
});

test('inactive key deletion and sample responses are localized with the required fields',()=>{
  const file='api_compat.xml';
  const en=resource('en',file);
  const expected={
    compat_erase_saved:[],
    compat_erase_saved_confirm:['%1$s'],
    compat_test_result:['%1$s','%2$s','%3$s'],
  };
  for(const code of codes){
    const localized=resource(code,file);
    assert.deepEqual([...localized.keys()].sort(),[...en.keys()].sort(),code);
    for(const [key,args] of Object.entries(expected)){
      assert.deepEqual(placeholders(localized.get(key)),args,code+' '+key);
      if(code!=='en')assert.notEqual(localized.get(key),en.get(key),code+' '+key);
    }
  }
});

test('native locale fallback, mixed-script decisions and output validation', {skip:!process.env.JAVA_HOME},()=>{
  const scratch=mkdtempSync(join(tmpdir(),'tubelens-languages-'));
  try{
    copyFileSync(new URL('LanguageRules.java',java),join(scratch,'LanguageRules.java'));
    writeFileSync(join(scratch,'Check.java'),`package kr.tubelens.player;
import java.util.*;
public class Check {
 public static void main(String[] args){
  String[] codes=${JSON.stringify(codes).replace('[','{').replace(']','}')};
  assert Arrays.equals(codes,LanguageRules.CODES);
  for(String code:codes){
   assert code.equals(LanguageRules.supported(code)):code;
   assert !LanguageRules.targetName(code).isEmpty():code;
  }
  for(String[] pair:new String[][]{{"tr-TR","tr"},{"pt-BR","pt"},{"in-ID","id"},{"zh-Hant-CN","zh-Hant"},
     {"zh-CN","zh-Hans"},{"zh-HK","zh-Hant"},{"zh","zh-Hans"},{"nl-NL","en"}}){
   assert pair[1].equals(LanguageRules.deviceDefault(Locale.forLanguageTag(pair[0]))):pair[0];
  }
  assert LanguageRules.supported("zh").isEmpty();
  assert LanguageRules.supported("xx-x-invalid").isEmpty();
  assert !LanguageRules.needs("기다려 주세요.", "ko");
  assert LanguageRules.needs("기다려 주세요.", "tr");
  assert LanguageRules.needs("기다려 주세요. A separate long sentence.", "ko");
  assert !LanguageRules.needs("字幕を選択", "ja");
  assert LanguageRules.needs("明日", "ja");
  assert LanguageRules.needs("Ciao a tutti", "es");
  assert !LanguageRules.readableInput("🌍 https://example.com @sample #demo 123");
  assert !LanguageRules.missing("Comment allez-vous ?", "كيف حالك؟", "ar");
  assert LanguageRules.missing("Comment allez-vous ?", "Bonjour !", "ar");
  assert !LanguageRules.missing("ChatGPT", "ChatGPT", "ko");
 }
}
`,'utf8');
    const extra=process.platform==='win32'?'.exe':'';
    for(const [name,args] of [['javac',['--release','17','-encoding','UTF-8','-d','out','LanguageRules.java','Check.java']],
      ['java',['-ea','-cp','out','kr.tubelens.player.Check']]]){
      const r=spawnSync(join(process.env.JAVA_HOME,'bin',name+extra),args,{cwd:scratch,encoding:'utf8',timeout:20000});
      assert.equal(r.status,0,r.error?.message||r.stderr);
    }
  }finally{rmSync(scratch,{recursive:true,force:true});}
});

test('the app language picker and Android system locales match every supported language',()=>{
  const appLocaleXml=readFileSync(new URL('xml/app_locales.xml',res),'utf8');
  const strings=readFileSync(new URL('values/lens_strings.xml',res),'utf8');
  const items=name=>[...strings.split('name="'+name+'"')[1].split('</string-array>')[0].matchAll(/<item>([^<]+)<\/item>/g)].map(m=>m[1]);
  assert.deepEqual([...appLocaleXml.matchAll(/<locale android:name="([^"]+)"/g)].map(m=>m[1]),codes);
  assert.deepEqual(items('lens_app_language_tags'),codes);
  assert.equal(new Set(items('lens_app_language_names')).size,codes.length);
  const preferences=readFileSync(new URL('Preferences.java',java),'utf8');
  assert.match(preferences,/return selected\.isEmpty\(\)\?deviceLanguage\(\):selected/);
  assert.match(preferences,/uiLanguage\(\)\{return AppLanguage\.effective/);
});
