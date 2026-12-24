"""Cuts the TV reels (public/assets/tv): real films with captions over old records. Needs ffmpeg, Pillow and a folder with raw/ (films), mus/ (records),
src/ (three reels as they were) and font/ in it; where each came from is in docs/LICENSES.md.
usage: TV=/folder python3 -I reels.py [names]"""
import subprocess, sys, os, json, concurrent.futures as cf
from PIL import Image, ImageDraw, ImageFont
R=os.environ['TV'].rstrip('/')+'/'; RAW=R+'raw/'; OUT=R+'out/'; TMP=R+'tmp/'
os.makedirs(OUT,exist_ok=True); os.makedirs(TMP,exist_ok=True)
W,H=512,384
# film: (file, crop as share of the frame: left, top, width, height)
F={'proof':('nlm-9423676.mp4',(.02,.02,.96,.96)),'problem':('nlm-9421645.mp4',(.02,.02,.96,.96)),'roof':('nlm-9423318.mp4',(.01,.01,.98,.98)),
   'sani':('nlm-9301354A.mp4',(.01,.01,.98,.98)),'norway':('norway.ogv',(.03,.03,.94,.94)),'reward':('reward.mp4',(.03,.03,.94,.94)),
   'dom':('dominance.mp4',(.03,.03,.94,.94)),'social':('social.mp4',(.03,.03,.94,.94)),'test':('testing.mp4',(.03,.03,.94,.94)),
   'harvest':('harvest.mp4',(0,0,1,1)),'u_nest':('../src/rat_nest.mp4',(0,0,1,1)),'u_soap':('../src/rat_soap.mp4',(0,0,1,1)),'u_sports':('../src/rat_sports.mp4',(0,0,1,1))}
def font(n,s,w=None):
    f=ImageFont.truetype(R+'font/'+n+'.ttf',s)
    if w: f.set_variation_by_axes([w])
    return f
S=2 # text is set at twice the size and brought down, for clean edges
def fit(d,t,n,s,w,room):
    while True:
        f=font(n,s,w)
        if d.textlength(t,font=f)<=room or s<16: return f
        s-=1
def text(d,x,y,t,n,s,c,w=None,anchor='ls',room=560):
    d.text((x*S,y*S),t,font=fit(d,t,n,s*S,w,room*S),fill=c,anchor=anchor)
def wrap(d,t,f,room):
    out=['']
    for w in t.split(' '):
        if d.textlength((out[-1]+' '+w).strip(),font=f)>room: out.append(w)
        else: out[-1]=(out[-1]+' '+w).strip()
    return out
OS,BA,GE='Oswald','Barlow-SemiBold','Gelasio'
def lower(d,a,b,bg,ca,cb,bar=None,x=44,y=362,h=78):
    d.rectangle([0,y*S,640*S,(y+h)*S],fill=bg)
    if bar: d.rectangle([0,y*S,22*S,(y+h)*S],fill=bar)
    text(d,x,y+36,a,OS,29,ca,650); text(d,x,y+64,b,BA,21,cb)
def tag(d,t,c,bg,n=OS,w=650,s=25,right=True):
    f=font(n,s*S,w if n!=BA else None); L=d.textlength(t,font=f)/S+26; x=640-34-L if right else 34
    d.rectangle([x*S,30*S,(x+L)*S,(30+s*1.55)*S],fill=bg); d.text(((x+13)*S,(30+s*.775)*S),t,font=f,fill=c,anchor='lm')
def sub(d,t,c='#fff',bg=(0,0,0,185),n=BA,s=25,w=None):
    f=font(n,s*S,w); rows=wrap(d,t,f,540*S); lh=s*1.38; h=len(rows)*lh+18
    d.rectangle([0,(440-h)*S,640*S,440*S],fill=bg)
    for i,r in enumerate(rows): d.text((320*S,(440-h+9+lh*(i+.5))*S),r,font=f,fill=c,anchor='mm')
def home(d,k): lower(d,*k,(243,234,214,245),'#1d3f30','#1d3f30','#2f6b4f'); tag(d,'This Old Hole','#f3ead6',(47,107,79,240))
def human(d,k): lower(d,*k,(8,16,10,205),'#8fe08a','#fff'); tag(d,'Human Planet','#8fe08a',(8,10,12,190))
def travel(d,k): 
    d.rectangle([36*S,344*S,480*S,434*S],fill=(15,127,134,240)); d.rectangle([36*S,344*S,480*S,350*S],fill='#ffcf4a')
    text(d,54,388,k[0],OS,32,'#fff',650,room=410); text(d,54,419,k[1],BA,20,'#e9fbfb',room=410); tag(d,'Trash Travel','#0b4b50','#ffcf4a',s=23)
def geo(d,k):
    if k==1: text(d,320,232,'RAT GEO',OS,74,'#fff',700,'ms'); text(d,320,286,'WILD',OS,44,'#ffa23f',650,'ms')
    tag(d,'Rat Geo Wild','#ffa23f',(8,10,12,150))
def music(d,k):
    tag(d,'STV','#fff','#ff4f9a',s=32)
    if k: 
        d.rectangle([28*S,344*S,330*S,438*S],fill=(8,10,12,170)); text(d,42,372,k[0],BA,25,'#fff'); text(d,42,400,k[1],BA,22,'#fff',room=276); text(d,42,427,k[2],BA,19,'#dfe3e8',room=276)
def history(d,k): sub(d,k,bg=(14,10,4,215),n=GE,s=26,w=450); tag(d,'Rat History','#e8c987',(14,10,4,215),n=GE,w=600)
def crime(d,k): sub(d,k[1]); tag(d,'Crumb Crime','#ffe04a',(0,0,0,155),right=False); tag(d,k[0],'#fff',(0,0,0,155))
def hunt(d,k):
    d.rectangle([0,28*S,640*S,100*S],fill=(12,12,10,215)); d.rectangle([0,100*S,640*S,105*S],fill='#f2641c')
    text(d,44,60,k[0],OS,28,'#f2641c',650,room=360); text(d,44,88,k[1],BA,20,'#fff'); text(d,596,58,'Predator Week',OS,22,'#fff',650,'rs')
def horror(d,k):
    if k is None:
        d.rectangle([0,0,640*S,480*S],fill='#000'); text(d,320,232,'The Man in the Apron',GE,47,'#d8231f',700,'ms'); text(d,320,286,'Midnight. Bring the whole litter.',GE,24,'#fff',450,'ms'); return
    sub(d,k,bg=(0,0,0,200),n=GE,s=27,w=450)
def bins(d,k): lower(d,*k,(29,90,52,240),'#fff','#d6f2dc'); d.rectangle([0,362*S,640*S,365*S],fill='#fff'); tag(d,'Bin 17','#fff',(29,90,52,240))
def nest(d,k):
    d.ellipse([40*S,42*S,56*S,58*S],fill='#d3262b'); text(d,66,58,'Live   '+k[0],BA,23,'#fff'); tag(d,'Nest Cam','#ffcf8a',(8,10,12,150)); sub(d,k[1],bg=(0,0,0,120))
def soap(d,k): sub(d,k,c='#ffe98a'); tag(d,'Days of Our Litters','#fff',(8,10,12,190),n=GE,w=500,s=23)
def sports(d,k):
    ev,line,a,b=k; d.rectangle([36*S,30*S,304*S,96*S],fill='#10151d'); d.rectangle([36*S,30*S,44*S,96*S],fill='#e5322d')
    for i,(n,v) in enumerate((('Roof rat',a),('Norway rat',b))): text(d,56,56+i*32,n,BA,23,'#fff'); text(d,290,57+i*32,str(v),OS,26,'#ffd43a',650,'rs')
    d.rectangle([0,376*S,640*S,438*S],fill=(16,21,29,225)); d.rectangle([0,376*S,196*S,438*S],fill='#e5322d'); text(d,34,417,'Rat Sports',OS,30,'#fff',650); text(d,214,402,ev,OS,22,'#ffd43a',500,room=400); text(d,214,427,line,BA,19,'#fff',room=400)
def white(d,k): lower(d,*k,(10,12,16,200),'#f2f4f7','#c3ccd8'); tag(d,'The White Rats','#f2f4f7',(10,12,16,200),n=GE,w=500,s=22)
def maze(d,k): lower(d,*k,(20,24,40,215),'#ffd98a','#fff'); tag(d,'Maze Night','#ffd98a',(20,24,40,215))
def harvest(d,k): 
    if k: text(d,34,446,k,BA,17,'#ffffff')
P=dict # one reel: style, sound, clips (film, from, seconds, words)
REELS={
 'home':P(num=3,name='This Old Hole',style=home,sound='mus/whistler.mp3',clips=[('proof',93,3.5,('This Old Hole','Tonight: getting in')),('proof',103.5,8.5,('Project 1: front door','Time: one night. Tools: you')),('proof',117,4,('Project 1: front door','Start with a crack')),('proof',141,7,('What to avoid','Wire mesh. Tastes of nothing')),('proof',177,5,('Plywood','4 nights')),('proof',189.5,5,('Marine sheathing','7 nights')),('proof',202,5,('Aluminum','11 nights. Worth it')),('proof',214,5,('Asbestos board','51 nights. Please do not')),('proof',226,5.5,('Aluminum channel','170 nights. Call a cousin')),('proof',464,8,('Trouble ahead','Two of our crew take a look'))]),
 'human':P(num=4,name='Human Planet',style=human,sound='mus/danube.mp3',clips=[('sani',945,6.5,('Adult female','She washes the food. She will throw it away.')),('problem',305,7,('Adult male','He makes far more food than he needs.')),('problem',328.1,2.7,('Adult male','Then he puts it where we can reach.')),('proof',1078,7,('The bin','The best parts go in here. A mystery.')),('problem',261.5,7.5,('Greeting','He nods at strangers. He does not sniff.')),('sani',814,6,('Play','They chase a ball in a cage. No one eats it.')),('proof',368,6.5,('Nest building','He gathers wire. It is not food.')),('problem',823.6,2.7,('Migration','They travel inside metal shells.')),('sani',1186.7,4.1,('The herd','By day they sit at wood and feed on paper.')),('problem',546,4.5,('The young','Enormous. Useless for years.'))]),
 'travel':P(num=7,name='Trash Travel',style=travel,sound='mus/aloha.mp3',clips=[('sani',94,5,('Welcome','Fly nowhere. Eat everything.')),('sani',404.45,4.6,('Hidden Glade','Quiet, leafy, never once collected.')),('sani',214,5.5,('Porch Bay','Three bins, sea of leftovers.')),('norway',316,7,('Burrow and breakfast','Private entrance. Dirt floors throughout.')),('sani',729,8,('City Dump','Watch the evening delivery.')),('sani',753,5.5,('Mount Garbage','Climb it. Then eat it.')),('sani',777,6,('Mount Garbage','Mind the loud machine.')),('sani',690,6,('Hog Farm Spa','Shared dining with very large guests.')),('problem',933,7,('Trash Travel','Book now. Collection is on Thursday.'))]),
 'geo':P(num=8,name='Rat Geo Wild',style=geo,sound='film',clips=[('norway',541.7,5,1),('norway',546.7,65,0)]),
 'music':P(num=10,name='Squeak TV',style=music,sound='mus/kitten-o.mp3',clips=[('roof',342.4,5.4,('Zez Confrey','“Kitten on the Keys”','New York, 1921')),('reward',550,5,0),('dom',433,6,0),('roof',367.2,1.6,0),('reward',720,6,0),('roof',398,6,0),('dom',79,5,0),('roof',326,6,0),('reward',803,6,0),('roof',806,5,('Zez Confrey','“Kitten on the Keys”','New York, 1921'))]),
 'history':P(num=12,name='Rat History',style=history,sound='mus/swan.mp3',clips=[('problem',735.9,3.1,'Rats. The whole story.'),('problem',746,6,'1348. Everyone feels unwell. We are blamed.'),('problem',669,7,'In fact it was the flea. We keep telling them.'),('problem',774,8,'We went to sea. Black marks show where we were welcome.'),('problem',801,6.5,'1907. San Francisco. Lovely bins.'),('problem',812,6,'Humans came along to drive the ships.'),('problem',823.6,2.7,'Then they learned to fly, so we did too.'),('problem',845,6,'The cousins. They stand up a lot.'),('problem',856,5,'A smaller cousin. We do not discuss him.'),('problem',944,6,'And here we are today. Thank you for the food.')]),
 'crime':P(num=13,name='Crumb Crime',style=crime,sound='mus/marionette.mp3',clips=[('problem',43,5,('21:02','Suspect enters from the yard.')),('problem',52.5,6.5,('21:03','She checks the bin.')),('problem',107.5,6,('21:11','A second suspect, over the door.')),('problem',416.5,5,('21:14','The hole had been there for years.')),('problem',131,5,('21:20','The lid was no obstacle.')),('problem',86,8,('21:26','The pantry. Shelf two.')),('problem',176,5,('21:31','This cheese was whole on Monday.')),('problem',213.5,4.5,('21:38','A suspect hides inside a lamp.')),('problem',284.5,5.5,('21:52','Every plate was checked.')),('problem',427,9,('22:14','The escape route: one small hole.'))]),
 'hunt':P(num=14,name='Predator Week',style=hunt,sound='mus/tell.mp3',clips=[('roof',750,8,('Rat snake','No legs. Do not let that fool you.')),('roof',758,8,('Rat snake','He is thinking about it.')),('sani',178.3,5.3,('The dog','Loud, friendly, not to be trusted.')),('sani',777,6,('The bulldozer','Slow, but it never sleeps.')),('proof',812,6,('The box','Free food inside. Ask yourself why.')),('roof',82,8,('Know your exits','Pipes, grass, beams. Learn them all.')),('dom',433,6,('Your brother','The most dangerous of all, near cheese.')),('sani',346,5,('The lid','It has never hurt anyone. We still hate it.')),('sani',274,7,('The man','He bends down. That is when you go.'))]),
 'horror':P(num=16,name='Midnight Nibbles',style=horror,sound='mus/macabre.mp3',clips=[('sani',1202,5,'The bins were always full.'),('roof',174,5.5,'Life was good.'),('problem',944,5,'There were eleven of us.'),('problem',636,5,'Then he moved in.'),('problem',374,6,'He had a kitchen.'),('problem',383,6,'He cooked all night.'),('problem',328.1,2.7,'He never ate any of it.'),('roof',686,5.5,'Gary went to look.'),('problem',416.5,4,'Gary?'),('proof',767,6,'He knows where we walk.'),('proof',1090,4.5,'We live under the sink.'),('roof',806,4,'Nobody breathe.'),('roof',812,4,None)]),
 'bins':P(num=17,name='The Bin Channel',style=bins,sound='mus/clock.mp3',clips=[('sani',381,5,('Good morning, bin fans','A classic outdoor setup')),('sani',298,6,('Bin of the week','Heavy gauge. Galvanized')),('sani',346,5,('Bin of the week','The lid is tight. Boo')),('sani',357.5,5,('Bin of the week','Look at that base')),('sani',370,5,('Bin of the week','Has its own patio')),('sani',502,5.5,('Bin houses','A house. For bins')),('sani',526,5,('Live spill','It is on the ground! It is on the ground!')),('sani',540,6,('Truck watch','Rear loader. What a machine')),('sani',586,5,('Big Bin Special','The biggest bin we have ever shown')),('sani',638,10,('Big Bin Special','Up she goes')),('sani',660,5,('Big Bin Special','Goodbye, big bin'))]),
 'nest':P(num=9,name='Nest Cam',style=None,sound='film',clips=[('u_nest',0,12.5,None),('u_nest',30.5,14.5,None),('u_nest',45.8,7,None),('u_nest',90.9,14,None),('u_nest',118.4,12,None)]),
 'soap':P(num=15,name='Days of Our Litters',style=soap,sound='film0',clips=[('u_soap',0,5.6,'“I told you never to come here, Brenda.”'),('u_soap',5.9,8,'“This is my wall, Derek. It was always my wall.”'),('u_soap',24.4,7,'“I have been living in the lamp.”'),('u_soap',44.7,6,'“Your mother is my mother!”'),('u_soap',60,8,'“I am stuck. Tell him I am staying.”'),('u_soap',84.8,8,'“They have your eyes. All eleven of them.”'),('u_soap',103.2,7,'“You were dead!” “I was in the garage!”'),('u_soap',115.9,6,'“Read my palm, Brenda.”'),('u_soap',165.1,6,'Will Brenda forgive Derek? Find out tomorrow.')]),
 'sports':P(num=6,name='Rat Sports',style=sports,sound='film',clips=[('u_sports',0,8.8,('Small pipe final','Both climbers are ready',0,0)),('u_sports',8.9,9.2,('Small pipe final','Roof rat: up in one go',1,0)),('u_sports',103.1,11.8,('Brick wall','Roof rat finds every ledge',3,1)),('u_sports',115.1,8.2,('Brick wall','Norway rat, working hard',4,1)),('u_sports',133.9,7.4,('High wire','Roof rat takes a walk',4,2)),('u_sports',141.5,5.9,('High wire','Norway rat. Oh no',5,2)),('u_sports',157.95,3.1,('High pipe sprint','And the Norway rat is off',6,2)),('u_sports',183.3,2,('Full time','Roof rat leaves by the wall',6,3))]),
 'white':P(num=18,name='The White Rats',style=white,sound='mus/nola_vin.mp3',clips=[('dom',54,9,('Yale University, 1940','A pellet of food, and one very polite guest')),('dom',73,10,('Yale University, 1940','Three brothers share a table')),('dom',142,9,('Yale University, 1940','Room for everyone, more or less')),('reward',175,6,('Motivation and Reward, 1948','She has heard that something falls out of here')),('reward',197,8,('Motivation and Reward, 1948','Face first, then paws')),('reward',384,8,('Motivation and Reward, 1948','A good look at the camera')),('social',290,8,('Yale University, 1940','Dinner time')),('reward',722,5,('Motivation and Reward, 1948','And then a hug'))]),
 'maze':P(num=19,name='Maze Night',style=maze,sound='mus/liebes.mp3',clips=[('test',288.4,11,('The high maze','Columbia University. No walls, no net')),('test',302,12,('The high maze','She has done this before')),('test',373,12,('First night','Every dead end is worth a look')),('test',425,10.2,('First night','Supper, at last')),('test',505,10,('Last night','No wrong turns')),('test',516,8,('Last night','Straight to the food box'))]),
 'harvest':P(num=20,name='Harvest Mouse Cam',style=harvest,sound='mus/swan.mp3',start=62,wide=True,clips=[('harvest',0,16,''),('harvest',44,16,''),('harvest',70,18,''),('harvest',124,14,'')]),
}
def run(*a): 
    r=subprocess.run(a,capture_output=True,text=True)
    if r.returncode: raise SystemExit(' '.join(a)[:300]+'\n'+r.stderr[-900:])
def make(name):
    c=REELS[name]; w,h=(640,360) if c.get('wide') else (W,H); args=['nice','-n','3','ffmpeg','-v','error','-y','-threads','2']; g=[]; n=len(c['clips']); film=c['sound'].startswith('film')
    for f,s,t,_ in c['clips']: args+=['-ss',str(s),'-t',str(t),'-i',RAW+F[f][0]]
    k=n
    for i,(f,s,t,words) in enumerate(c['clips']):
        x,y,cw,ch=F[f][1]; colour='' if c.get('wide') else ',format=gray,format=yuv420p'
        flat='' if f.startswith('u_') else ',normalize=blackpt=black:whitept=white:smoothing=24:independence=0:strength=0.75'
        base=f'[{i}:v:0]crop=iw*{cw}:ih*{ch}:iw*{x}:ih*{y},scale={w}:{h}:flags=lanczos,setsar=1,fps=24,trim=duration={t},setpts=PTS-STARTPTS{flat},hqdn3d=3:2:7:5{colour}'
        if c['style'] is None or words is None and name!='horror' or words=='': g.append(base+f'[v{i}]')
        else:
            p=f'{TMP}{name}{i}.png'; im=Image.new('RGBA',(640*S,480*S),(0,0,0,0)); c['style'](ImageDraw.Draw(im,'RGBA'),words); im.resize((w,h),Image.LANCZOS).save(p)
            args+=['-i',p]; g.append(base+f'[b{i}];[b{i}][{k}:v]overlay=0:0:format=auto,format=yuv420p[v{i}]'); k+=1
        if film and c['sound']!='film0': g.append(f'[{i}:a:0]aformat=sample_rates=48000:channel_layouts=mono,atrim=duration={t},asetpts=PTS-STARTPTS,afade=t=in:d=0.15,afade=t=out:st={t-.15}:d=0.15,apad,atrim=duration={t}[a{i}]')
    total=sum(x[2] for x in c['clips'])
    if film and c['sound']!='film0': g.append(''.join(f'[v{i}][a{i}]' for i in range(n))+f'concat=n={n}:v=1:a=1[v][a0]')
    else:
        args+=(['-ss','0','-t',str(total),'-i',RAW+F['u_soap'][0]] if c['sound']=='film0' else ['-ss',str(c.get('start',0)),'-i',R+c['sound']])
        g.append(''.join(f'[v{i}]' for i in range(n))+f'concat=n={n}:v=1:a=0[v]'); g.append(f'[{k}:a:0]aformat=sample_rates=48000:channel_layouts=mono,silenceremove=start_periods=1:start_threshold=-34dB,atrim=duration={total},asetpts=PTS-STARTPTS,highpass=f=90,lowpass=f=7500,afade=t=in:d=0.4,afade=t=out:st={total-1.2}:d=1.2[a0]')
    g.append(f'[a0]loudnorm=I={-26 if name in ("nest","harvest") else -20}:TP=-3:LRA=9,aresample=32000,apad,atrim=duration={total}[a]')
    mid=f'{TMP}{name}.mkv'
    run(*args,'-filter_complex',';'.join(g),'-map','[v]','-map','[a]','-c:v','libx264','-preset','ultrafast','-qp','8','-c:a','pcm_s16le',mid)
    kb=int(8*(1.05e6*(1.25 if c.get('wide') else 1))/total/1000-41)
    v=['-c:v','libx264','-preset','slow','-profile:v','high','-level','3.1','-pix_fmt','yuv420p','-b:v',f'{kb}k','-maxrate',f'{kb*3}k','-bufsize',f'{kb*6}k','-g','120','-aq-mode','3','-threads','2','-passlogfile',TMP+name]
    run('nice','-n','3','ffmpeg','-v','error','-y','-i',mid,*v,'-pass','1','-an','-f','null','/dev/null')
    run('nice','-n','3','ffmpeg','-v','error','-y','-i',mid,*v,'-pass','2','-c:a','aac','-b:a','40k','-ac','1','-map_metadata','-1','-movflags','+faststart',OUT+name+'.mp4')
    run('ffmpeg','-v','error','-y','-i',OUT+name+'.mp4','-vf',f"fps={16/total:.4f}:start_time=0,scale=256:-1,tile=4x4",'-frames:v','1',R+f'look/out_{name}.jpg')
    return name,round(total,1),os.path.getsize(OUT+name+'.mp4')
if __name__=='__main__':
    want=sys.argv[1:] or list(REELS)
    with cf.ThreadPoolExecutor(3) as ex:
        for r in ex.map(make,want): print(*r,flush=True)
