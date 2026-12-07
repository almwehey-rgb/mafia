function sessionKey(code) { return `mafia-session-${code}`; }
function readSessionRecord(key) {
  try { return JSON.parse(localStorage.getItem(key)); }
  catch { return null; }
}
function savedSeat(key) {
  const seat=readSessionRecord(key);
  return typeof seat?.playerId==='string' && seat.playerId.trim() &&
    typeof seat.playerToken==='string' && seat.playerToken.trim() ? seat : null;
}
function saveSession(host) {
  const session = { code: game.code, host, hostToken, playerToken, playerId, profileToken };
  localStorage.setItem('mafia-session', JSON.stringify(session));
  localStorage.setItem(sessionKey(game.code), JSON.stringify(session));
}
function clearSession() {
  localStorage.removeItem('mafia-session');
}
function discardSavedSession(session){
  if(!session?.code)return;
  for(const key of [sessionKey(session.code),'mafia-session']){
    const saved=readSessionRecord(key);
    const identity=['code','playerId','playerToken','hostToken','spectatorId','spectatorToken'];
    if(saved && identity.every(field=>(saved[field]||'')===(session[field]||'')))localStorage.removeItem(key);
  }
}
