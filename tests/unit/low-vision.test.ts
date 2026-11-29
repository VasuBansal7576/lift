import {describe,it,expect} from 'vitest';
import {PNG} from 'pngjs';
import {blurViewport} from '../../panel/observe.ts';
import {candidates} from '../../panel/search.ts';
import {validAction} from '../../panel/planner.ts';
describe('low vision screen-pixel perception',()=>{
 it('blurs pixels without changing viewport geometry or amplifying the radius by zoom',()=>{
  const png=new PNG({width:15,height:15});png.data.fill(255);for(let c=0;c<3;c++)png.data[(7*15+7)*4+c]=0;
  const input=PNG.sync.write(png),out=PNG.sync.read(blurViewport(input,0.5));
  expect(out.width).toBe(15);expect(out.height).toBe(15);expect(out.data[(7*15+7)*4]).toBeGreaterThan(0);expect(out.data[(7*15+10)*4]).toBe(255);expect(blurViewport(input,0)).toBe(input);
 });
 it('pans horizontally and scrolls before unrelated dark text, while matching OCR wins',()=>{
  const o:any={kind:'screenshot-ocr',width:1024,height:768,words:[{text:'Brand',x:10,y:10,width:50,height:30,surface:'inverted'},{text:'Downloads',x:10,y:100,width:150,height:30,surface:'plain'}]};
  const list=candidates('low-vision','Open Downloads',o,[]);
  expect(list[0].label).toBe('Downloads');expect(list.findIndex(c=>c.label==='Scroll down')).toBeLessThan(list.findIndex(c=>c.label==='Brand'));
  for(const direction of ['left','right']){expect(list.some(c=>c.action.type==='scroll'&&c.action.direction===direction)).toBe(true);expect(validAction({type:'scroll',direction},'low-vision',o)).toBe(true);expect(validAction({type:'scroll',direction},'blind',o)).toBe(false);expect(validAction({type:'scroll',direction},'keyboard',o)).toBe(false)}
 });
});
