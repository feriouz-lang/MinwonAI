// Fingerprints are computed only on a diagnostic export. PDF text is not exported.
async function digest(bytes){
  const value=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(value),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function indexManifest(docs){
  const encoder=new TextEncoder();
  const manifest=[];
  for(const doc of docs){
    const units=(doc.index??[]).map(u=>[u.page,u.sectionStart??u.start,u.law??'',u.title??'',u.text]);
    const textHash=await digest(encoder.encode(JSON.stringify(units)));
    const vectors=doc.embedding?.vectors;
    manifest.push({filename:doc.filename,category:doc.category,pages:doc.pages.length,
      units:units.length,indexVersion:doc.indexVersion,textHash,embedding:doc.embedding?.signature??null,
      vectorHash:vectors?.length?await digest(vectors):null});
  }
  return manifest;
}
