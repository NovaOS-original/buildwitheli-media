import React,{useState} from 'react';

const flakes = Array.from({length:16},(_,index)=>({
  id:index,
  left:`${(index*37)%100}%`,
  delay:`-${(index*7)%19}s`,
  duration:`${14+(index%6)*3}s`,
  size:`${10+(index%4)*3}px`
}));

function christmasMessage(){
  const now=new Date();
  if(now.getMonth()!==11)return '';
  if(now.getDate()===25)return 'Merry Christmas!';
  if(now.getDate()>25)return 'Keep the season’s stories going';
  const target=new Date(now.getFullYear(),11,25);
  const days=Math.max(1,Math.ceil((target.getTime()-now.getTime())/86400000));
  return `${days} ${days===1?'day':'days'} until Christmas`;
}

export function ChristmasRibbon({visible=true}){
  const [snowEnabled,setSnowEnabled]=useState(true);
  const message=christmasMessage();
  if(!visible||!message)return null;
  return <>
    <aside className="christmas-ribbon" aria-label="BUILDWITHELI MEDIA Christmas Edition">
      <div className="christmas-ribbon-copy">
        <span className="christmas-kicker">BUILDWITHELI MEDIA · CHRISTMAS EDITION</span>
        <strong>{message}</strong>
      </div>
      <button type="button" className="christmas-snow-toggle" aria-pressed={snowEnabled} onClick={()=>setSnowEnabled(value=>!value)}>
        <span aria-hidden="true">❄</span> Snow {snowEnabled?'on':'off'}
      </button>
    </aside>
    {snowEnabled&&<div className="christmas-snow" aria-hidden="true">
      {flakes.map(flake=><span key={flake.id} className="christmas-flake" style={{left:flake.left,animationDelay:flake.delay,animationDuration:flake.duration,fontSize:flake.size}}>❄</span>)}
    </div>}
  </>;
}

export function ChristmasSpotlight({onJoin}){
  if(new Date().getMonth()!==11)return null;
  return <section className="christmas-spotlight" aria-labelledby="christmas-spotlight-title">
    <div className="christmas-copy">
      <div className="eyebrow">A SEASONAL CREATOR CHALLENGE</div>
      <h2 id="christmas-spotlight-title">Make this Christmas a story worth sharing.</h2>
      <p>From family traditions and hometown celebrations to food, music, gratitude and acts of kindness, share the moments that make the season meaningful.</p>
      <div className="christmas-prompts" aria-label="Christmas story ideas">
        <span>Christmas memories</span><span>Ghanaian traditions</span><span>Acts of kindness</span>
      </div>
      <button type="button" className="christmas-cta" onClick={onJoin}>Share your Christmas story ↗</button>
    </div>
    <div className="christmas-art" aria-hidden="true">
      <span className="christmas-tree">🎄</span>
      <span className="christmas-art-caption">STORIES BRING US TOGETHER</span>
    </div>
  </section>;
}
