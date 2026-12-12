import assert from 'node:assert/strict';

// Independent glass coordinates. The paper probe draws four vertical pixels,
// CoreInk eight horizontal pixels. Check every channel including the alpha of
// white background pixels without allocating two arrays per correct pixel.
export function checkPaperPixels(frame,{id,pressed,vertical}){
  const {pixels,width,height}=frame;
  assert.equal(pixels.length,width*height*4,id+' RGBA length');
  const black=[];
  for(let y=0,at=0;y<height;y++){
    for(let x=0;x<width;x++,at+=4){
      const value=pressed&&(vertical?x===0&&y<4:y===0&&x<8)?0:255;
      if(pixels[at]!==value||pixels[at+1]!==value||pixels[at+2]!==value||pixels[at+3]!==255){
        assert.deepEqual(Array.from(pixels.slice(at,at+4)),[value,value,value,255],id+' pixel '+x+','+y);
      }
      if(pixels[at]===0)black.push([x,y]);
    }
  }
  return black;
}
