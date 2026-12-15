function nameOf(id) { return game?.players.find((player) => player.id === id)?.name || 'لاعب'; }
function alivePlayers() { return game.players.filter((player) => player.alive); }
function choiceButtons(players, action, options = {}) {
  const picks=players.map((player) => `<button class="pick" aria-label="${escapeHtml(player.name)}${player.id===playerId?discussionText(' (أنت)',' (You)'):''}" data-initial="${escapeHtml(Array.from(String(player.name||'').trim())[0]||'')}" data-target="${escapeHtml(player.id)}" aria-pressed="${options.selected===player.id}" onclick="${action}(${jsArg(player.id)})">${options.icon || '👤'} ${escapeHtml(player.name)}${player.id === playerId ? ' (أنت / You)' : ''}</button>`).join('');
  return action==='castVote'||!picks?picks:`<div class="seat-grid">${picks}</div>`;
}
function jsArg(value) { return escapeHtml(JSON.stringify(String(value))); }
function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
}
