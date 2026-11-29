from PIL import Image,ImageDraw
from pathlib import Path
ps=list(Path('video/assets/stills').glob('*.jpg'))
out=Image.new('RGB',(1600,((len(ps)+3)//4)*255),'#202026');d=ImageDraw.Draw(out)
for i,p in enumerate(ps):
 im=Image.open(p);im.thumbnail((390,225));x=(i%4)*400;y=(i//4)*255;out.paste(im,(x,y));d.text((x+5,y+228),p.stem,fill='white')
out.save('/Users/vasu/Desktop/lift-ops/launch/checkpoints/source-sheet.jpg')
