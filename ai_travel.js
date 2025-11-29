/* 
ai_travel.js - lightweight AI Travel Partner integration
Uses websim.chat if available for higher-quality answers, otherwise falls back to a rule-based responder.
Exports: askAI(query, STATE) -> Promise<string>
*/

export async function askAI(query, STATE){
  const q = (query || '').trim();
  if(!q) return "Zəhmət olmasa sual verin.";
  // Try using websim chat completions (if available)
  try {
    if(window.websim && window.websim.chat && window.websim.chat.completions){
      const conversation = [
        { role: "system", content: "Sən faydalı, qısa və turizm yönümlü tövsiyələr verən köməkçisən. Cavabları azərbaycanca ver." },
        { role: "user", content: q }
      ];
      const completion = await window.websim.chat.completions.create({ messages: conversation });
      if(completion && completion.content) return completion.content;
    }
  } catch(e){
    console.warn('websim chat failed, falling back', e);
  }

  // Simple fallback: pattern-match a few intents
  const lower = q.toLowerCase();
  if(lower.includes('piknik') && lower.includes('quba')) {
    return "Qubada piknik üçün məsləhət: Quba çay sahələri və Qəçreş yaxınlığında sakit çəmənliklər var — asan giriş, uşaqlarla uyğundur; səhər üçün 10-20 AZN yeyinti planlayın, nəqliyyat 15–30 AZN ola bilər.";
  }
  if(lower.includes('ucuz') && lower.includes('bir günlük')) {
    return "Şimal bölgədə bir günlük ucuz plan: səhər Quba sahəsi, nahar üçün kiçik yerli kafe, sonra Qəçreşdə qısa yürüş; təxmini xərc: 40–70 AZN (nəqliyyat + yemək).";
  }
  if(lower.includes('ailə') || lower.includes('ailəlikcə')) {
    return "Ailə üçün tövsiyə: Şamaxı-da yüngül gəzinti + piknik, daha sonra Qobustan muzeyi; uşaq-yönümlü fəaliyyətlər və asan park yerləri mövcuddur. Uşaqlar üçün təhlükəsizlik: dağlıq izlərdə nəzarət vacib.";
  }
  // Place-specific search: try to find matching place in STATE pools
  for(const poolName of Object.keys(STATE.GLOBAL_POOLS || {})){
    const pool = STATE.GLOBAL_POOLS[poolName] || [];
    for(const p of pool){
      if((p.title || '').toLowerCase().includes(lower) || (p.desc || '').toLowerCase().includes(lower)){
        return `${p.title} — ${p.desc} Təxmini qiymət: ${(p.cost||0)} AZN. Məsləhət: ${p.info || 'Ətraflı məlumat üçün soruşun.'}`;
      }
    }
  }
  // default helpful answer
  return "Bu mövzu haqqında qısa tövsiyə: büdcənizi, vaxtınızı və maraqlarınızı qeyd edin, mən uyğun marşrut və xərcləri təklif edim.";
}
