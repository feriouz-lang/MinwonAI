// Coordinates are projected onto the text direction so rotated tables work as well.
export function structurePdfPage(items, category) {
  const text = items.map(i => i.str + (i.hasEOL ? '\n' : ' ')).join('').trim();
  if (category !== '법령') return {text};
  const glyphs = items.filter(i => i.str.trim());
  const meta = glyphs.filter(i => /^\s*\[\s*시행/.test(i.str));
  if (meta.length < 2) return {text};
  const [a,b] = meta[0].transform;
  const scale = Math.hypot(a,b);
  if (!scale) return {text, unresolved:true};
  const across = i => (a*i.transform[4]+b*i.transform[5])/scale;
  const down = i => (b*i.transform[4]-a*i.transform[5])/scale;
  const columns = meta.sort((x,y)=>across(x)-across(y));
  if (columns.some((item,i)=>Math.abs(down(item)-down(columns[0]))>5 ||
      (i>0 && across(item)-across(columns[i-1])<50))) return {text, unresolved:true};
  const buckets = columns.map(()=>[]);
  for(const glyph of glyphs){
    if(down(glyph)<down(columns[0])-25)continue;
    const index=columns.findLastIndex(col=>across(glyph)>=across(col)-12);
    if(index>=0)buckets[index].push(glyph);
  }
  const sections=buckets.map((bucket,index)=>{
    const header=columns[index];
    const law=bucket.filter(i=>down(i)<down(header)-3).map(i=>i.str).join(' ').trim();
    const body=bucket.filter(i=>down(i)>down(header)+3).sort((i,j)=>down(i)-down(j));
    const lines=[];
    for(const glyph of body){
      const row=lines.at(-1);
      if(row && Math.abs(row.y-down(glyph))<2)row.items.push(glyph);
      else lines.push({y:down(glyph),items:[glyph]});
    }
    return {law,text:lines.map(row=>row.items.sort((i,j)=>across(i)-across(j)).map(i=>i.str).join(' ')).join('\n')};
  });
  return sections.every(s=>s.law) ? {text,sections} : {text,unresolved:true};
}
