import json, subprocess, time
from pathlib import Path
from PIL import Image
from selenium import webdriver
from selenium.webdriver.support.ui import WebDriverWait
out=Path('artifacts/maddy-banners');out.mkdir(parents=True,exist_ok=True)
for key in ('morning','afternoon','night'):
    path=Path('public/assets/banners/maddy-'+key+'-v1.png')
    with Image.open(path) as im:
        assert im.size==(2172,724), (key,im.size)
        assert im.mode=='RGB', (key,im.mode)
        im.verify()
server=subprocess.Popen(['node','scripts/serve.mjs'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
opts=webdriver.ChromeOptions()
for arg in ('--headless=new','--no-sandbox','--disable-dev-shm-usage'):opts.add_argument(arg)
opts.set_capability('goog:loggingPrefs',{'browser':'ALL'})
driver=webdriver.Chrome(options=opts);wait=WebDriverWait(driver,25);records=[];handle=None
try:
    time.sleep(1)
    for width in (1440,768,390,320):
        driver.execute_cdp_cmd('Emulation.setDeviceMetricsOverride',{'width':width,'height':900,'deviceScaleFactor':2,'mobile':False})
        for key,hour in (('morning',9),('afternoon',15),('night',21)):
            if handle:driver.execute_cdp_cmd('Page.removeScriptToEvaluateOnNewDocument',{'identifier':handle})
            script="const RealDate=Date,instant=RealDate.parse('2026-09-12T%02d:00:00-05:00');window.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[instant]))}static now(){return instant}};"%hour
            handle=driver.execute_cdp_cmd('Page.addScriptToEvaluateOnNewDocument',{'source':script})['identifier']
            driver.get('http://127.0.0.1:4173/index.html?preview=1')
            wait.until(lambda d:d.execute_script("const i=document.querySelector('.home-interior');return i&&i.complete&&i.naturalWidth>0"))
            data=driver.execute_script(r"""
              const i=document.querySelector('.home-interior'),hero=document.querySelector('.home-hero'),g=document.querySelector('.home-greeting');
              const r=i.getBoundingClientRect(),h=hero.getBoundingClientRect();
              const brand=getComputedStyle(document.documentElement).getPropertyValue('--brand-orange').trim().toLowerCase();
              const title=g.querySelector('h1'), textBox=title.getBoundingClientRect(), copy=g.getBoundingClientRect();
              const search=document.querySelector('.home-client');
              const actions=[...document.querySelectorAll('.dashboard-groups [data-menu-key]')];
              const accessible=actions.filter(action=>{
                const box=action.getBoundingClientRect();
                return box.height>=88 && box.width>=48 && box.bottom<=innerHeight && box.top>=0 &&
                  action.matches('a[href],button:not(:disabled)') && action.tabIndex>=0 &&
                  action.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2));
              }).map(action=>action.dataset.menuKey);
              const icons=[...document.querySelectorAll('.dashboard-menu-icon')];
              const saturated=icons.filter(icon=>{
                const style=getComputedStyle(icon),color=style.backgroundColor;
                const [r,g,b,a=1]=color.match(/[\d.]+/g).map(Number);
                const scale=color.startsWith('color(srgb')?255:1;
                return style.backgroundImage!=='none'||(Math.max(r,g,b)-Math.min(r,g,b))*scale*a>70;
              }).length;
              const tools=[...document.querySelectorAll('.home-tools .dashboard-menu-item.is-disabled')];
              const clippedTools=tools.filter(tool=>tool.offsetWidth && [...tool.querySelectorAll('strong,.dashboard-menu-status,.dashboard-menu-icon img')].some(part=>{
                const box=part.getBoundingClientRect(), parent=tool.getBoundingClientRect();
                return part.scrollWidth>part.clientWidth+1 || box.left<parent.left-1 || box.right>parent.right+1 ||
                       (part.tagName==='IMG' && box.width<20);
              })).map(tool=>tool.innerText);
              return {key:hero.dataset.moment,src:i.getAttribute('src'),width:innerWidth,height:h.height,
               clippedTools,brand,accessible,saturated,icons:icons.length,
               iconSize:Math.min(...icons.map(node=>node.getBoundingClientRect().width)),
               headline:parseFloat(getComputedStyle(title).fontSize),
               search:search.getBoundingClientRect().height, searchHref:search.pathname,
               natural:[i.naturalWidth,i.naturalHeight],density:i.naturalHeight/r.height,greeting:g.innerText,
               overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth,
               // The greeting overlays the empty left side of the illustration. Keep
               // all text within that column and clear of the character on the right.
               overlap:copy.right>h.left+.60*h.width || textBox.bottom>h.bottom || title.scrollWidth>title.clientWidth+1 ||
                [...g.children].some(n=>n.getBoundingClientRect().right>copy.right+1),
               imageHeight:r.height,
               actionsTop:document.querySelector('.dashboard-groups').getBoundingClientRect().top};
            """)
            assert data['key']==key and data['src'].endswith(key+'-v1.png'),data
            assert not data['overflow'] and not data['overlap'],data
            # 2172×724 native image. The full 390 px desktop banner uses 1.85×,
            # while tablet and phone retain more than 2×.
            assert data['density']>= (1.85 if width==1440 else 2),data
            assert data['iconSize']>=48 and data['search']>=66 and data['searchHref']=='/clientes.html',data
            assert data['headline']>=34,data
            assert not data['clippedTools'] and data['brand']=='#ff7a18',data
            assert data['icons']>=4 and not data['saturated'],data
            assert data['accessible']==['ventas','cotizaciones','abonos','remisiones'],data
            if width<=390:
                assert 258<=data['height']<=300 and data['imageHeight']==data['height'],data
                assert data['actionsTop']<=485,data
            else:
                assert 320<=data['height']<=390 and data['imageHeight']==data['height'],data
                if width==1440: assert data['height']==390 and data['headline']>=54,data
            driver.execute_async_script("const done=arguments[0];document.querySelector('.home-interior').decode().then(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))")
            driver.save_screenshot(str(out/(key+'-'+str(width)+'-2x.png')))
            records.append(data)
    driver.execute_script("""
      const PreviousDate=Date,instant=PreviousDate.parse('2026-09-13T12:00:00-05:00');
      window.Date=class extends PreviousDate {constructor(...args){super(...(args.length?args:[instant]))}static now(){return instant}};
      document.dispatchEvent(new Event('visibilitychange'));
    """)
    wait.until(lambda d:d.execute_script("const h=document.querySelector('.home-hero'),i=h.querySelector('.home-interior');return h.dataset.moment==='afternoon'&&i.src.endsWith('afternoon-v1.png')&&i.complete&&i.naturalWidth>0"))
    assert '13 de septiembre' in driver.find_element('css selector','.home-greeting > p').text
    assert 'Buenas tardes' in driver.find_element('css selector','.home-greeting-welcome').text
    print('RETURN_TO_APP_QA=scene, greeting and date refreshed without reload')
    errors=[e['message'] for e in driver.get_log('browser') if e['level']=='SEVERE' and 'favicon' not in e['message']]
    assert not errors,errors
    (out/'metrics.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf-8')
    print('MADDY_BANNER_QA='+json.dumps(records,ensure_ascii=False))
finally:
    driver.quit();server.terminate();server.wait(timeout=10)
