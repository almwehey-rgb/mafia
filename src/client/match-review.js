let persuasionSending = false;
function matchMomentCard(moment) {
  if (!moment) return '';
  const t=discussionText;
  const descriptions={
    jester_win:t('المهرّج أقنع الطاولة بإخراجه وفاز.','The jester won by getting voted out.'),
    judge_saved:t('القاضي حسم التعادل، والمحامي أنقذ اللاعب من الخروج.','The judge broke the tie, and the lawyer saved the player.'),
    judge:t('صوت القاضي حسم التعادل.','The judge cast the deciding vote.'),
    save:t('الحماية صدّت هجومًا ليليًا.','Protection stopped a night attack.'),
    lawyer:t('المحامي منع خروج اللاعب بعد التصويت.','The lawyer prevented a vote elimination.'),
    hostile_exit:t('التصويت أخرج واحدًا من خصوم الشعب.','The vote eliminated a village opponent.'),
    vote_exit:t('الطاولة صوّتت وأخرجت لاعبًا.','The table voted a player out.')
  };
  return `<h3>${t('لحظة المباراة','Match moment')}</h3><p>${t('الجولة','Round')} ${moment.round} · ${descriptions[moment.kind]}</p>`;
}

function persuasionCard(poll) {
  if (!poll) return '';
  const t=discussionText;
  const choices=poll.canVote && !poll.mine ? poll.candidates.filter(p=>p.id!==game.me?.id) : [];
  const options=choices.map(p=>`<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`).join('');
  const names=poll.leaders.map(p=>escapeHtml(p.name)).join('، ');
  return `<section><h3>${t('أقوى إقناع','Most persuasive')}</h3>
    <p>${poll.total ? (poll.leaders.length>1?t('تعادل','Tied'):t('المتصدر','Leading'))+' · '+names+' ('+poll.leaders[0].count+')' : t('بانتظار أول صوت','Waiting for the first vote')}</p>
    ${poll.mine ? '<p>'+t('تم تسجيل صوتك','Your vote is recorded')+'</p>' : ''}
    ${options ? `<form onsubmit="submitPersuasion(event)"><label>${t('من أقنعك أكثر؟','Who persuaded you most?')} <select required name="candidate"><option value="">${t('اختر لاعبًا','Choose a player')}</option>${options}</select></label>
    <button class="btn" ${persuasionSending?'disabled':''}>${t('تأكيد صوتي','Confirm my vote')}</button><p class="muted">${t('صوت اختياري واحد لكل لاعب، مستقل عن درجة الأداء.','One optional vote per player, separate from the performance rating.')}</p></form>` : ''}
    <span role="status" data-persuasion-feedback></span></section>`;
}

async function submitPersuasion(event) {
  event.preventDefault();
  const form=event.currentTarget;
  const target=form.elements.candidate.value;
  if (persuasionSending || !target || !game.matchReview?.persuasion?.canVote) return;
  const {code,matchId}=game;
  const seat=playerToken;
  const current=()=>game?.code===code && game.matchId===matchId && game.phase==='finished' && playerToken===seat;
  persuasionSending=true;
  form.querySelector('button').disabled=true;
  try {
    const result=await api({action:'persuasionVote',code,matchId,id:playerId,playerToken:seat,target});
    if (current()) {
      game.matchReview.persuasion=result.poll;
      (hostToken || delegatedHostMode) ? renderHost() : renderPlayer();
    }
  } catch {
    if (current()) {
      const label=document.querySelector('[data-persuasion-feedback]');
      if (label) label.textContent=discussionText('تعذّر تأكيد الصوت. انتظر تحديث النتيجة ثم حاول مجددًا.','Could not confirm your vote. Wait for the result to refresh and try again.');
    }
  } finally {
    persuasionSending=false;
    if (current()) document.querySelector('form[onsubmit="submitPersuasion(event)"] button')?.removeAttribute('disabled');
  }
}

function matchReviewCard() {
  const review = game.matchReview;
  if (game.phase !== 'finished' || !review) return '';
  const t = discussionText;
  const {votes, exits, players} = review;
  const rate = (hits,total) => total ? `${Math.round(100*hits/total)}% (${hits}/${total})` : '—';
  const highlights = {
    save:t('إنقاذ من هجوم ليلي','Night save'), judge:t('حسم التعادل','Broke a tie'),
    judge_saved:t('حسم التعادل والمحامي أنقذ الهدف','Broke a tie, target saved by lawyer'),
    lawyer:t('منع خروج لاعب بالتصويت','Prevented a vote elimination')
  };
  const contenders = players.filter(p => p.aimed >= 2 && p.hits);
  const best = Math.max(0,...contenders.map(p => p.hits/p.aimed));
  const rows = players.map(p => {
    const badges = Object.entries(p.highlights).map(([key,count]) => `${highlights[key]} × ${count}`);
    if (p.aimed>=2 && best && p.hits/p.aimed===best) badges.push(t('أدق تصويت','Most accurate voter'));
    const score = p.score === null
      ? '<span class="rating-empty">'+t('ما توفرت فرصة للتقييم','No opportunity to rate')+'</span>'
      : '<bdi class="rating-score" dir="ltr">'+p.score+'/10</bdi>';
    const metric = (label,value) => '<div><dt>'+label+'</dt><dd><bdi dir="ltr">'+value+'</bdi></dd></div>';
    return `<li class="rating-card"><div class="rating-title"><strong><bdi>${escapeHtml(p.name)}</bdi></strong>${score}</div>
      ${p.score!==null && !p.assessed ? '<small>'+t('تقييم المشاركة فقط','Participation rating only')+'</small>' : ''}
      <dl class="rating-metrics">
        ${metric(t('المشاركة في الفرص المسجّلة','Participation in recorded opportunities'),p.participated+'/'+p.opportunities)}
        ${p.aimed ? metric(t('دقّة أصواته مع القرية','Accuracy while in village'),rate(p.hits,p.aimed)) : ''}
        ${p.assessed>p.aimed ? metric(t('اختيارات ضد خصوم فريقه','Votes targeting team opponents'),p.aligned+'/'+p.assessed) : ''}
      </dl>
      ${badges.length ? '<div class="rating-highlights">'+badges.map(label=>'<span>'+label+'</span>').join('')+'</div>' : ''}</li>`;
  }).join('');
  const choices = {SKIP:t('امتناع','Abstained'), TIMEOUT:t('انتهت المهلة','Timed out'), GUILTY:t('مذنب','Guilty'), INNOCENT:t('بريء','Innocent')};
  const phases = {vote:t('تصويت','Vote'),nomination:t('ترشيح','Nomination'),verdict:t('حكم','Verdict')};
  const personal = review.personal.map(v => {
    const name = id => escapeHtml(game.players.find(p => p.id===id)?.name || t('لاعب غادر','Former player'));
    const choice = Object.hasOwn(choices,v.choice) ? choices[v.choice] : (v.targetName ? escapeHtml(v.targetName) : name(v.choice));
    return `<li>${t('جولة','Round')} ${v.round} · ${phases[v.phase]} · ${choice}${v.accused ? ' ('+(v.accusedName ? escapeHtml(v.accusedName) : name(v.accused))+')' : ''}</li>`;
  }).join('');
  return `<section class="card" data-no-translate><h2>${t('ملخص المباراة','Match recap')}</h2>
    ${matchMomentCard(review.moment)}
    <p><b>${t('دقّة تصويت الشعب','Village voting accuracy')} <bdi>${rate(votes.mafia+votes.serial,votes.total)}</bdi></b><br>
    ${t('أصوات على المافيا','Votes for Mafia')} ${votes.mafia} · ${t('على القاتل المتسلسل','For serial killer')} ${votes.serial} · ${t('امتناع أو انتهاء مهلة','Abstentions or timeouts')} ${votes.abstained}</p>
    <p>${t('الإقصاءات المباشرة بالتصويت أو المحكمة','Direct vote or trial eliminations')} ${exits.total} · ${t('نسبة إخراج خصوم الشعب','Hostile elimination rate')} <bdi>${rate(exits.mafia+exits.serial,exits.total)}</bdi> · ${t('مافيا','Mafia')} ${exits.mafia} · ${t('قاتل متسلسل','Serial killer')} ${exits.serial} · ${t('مهرّج','Jester')} ${exits.jester}</p>
    <h3>${t('تقييم كل لاعب','Player ratings')}</h3>
    <details class="rating-guide"><summary>${t('شلون نحسب التقييم؟','How are ratings calculated?')}</summary><p class="muted">${t('الدرجة من ١٠. نحسب المشاركة في التصويت والقرارات الليلية المسجّلة. عند اختيار أهداف مع الشعب أو المافيا، نصف الدرجة للمشاركة ونصفها لاختيار خصم. هدف الشعب المافيا أو القاتل، وهدف المافيا لاعب خارج فريقها. يُحسب الفريق وقت التصويت. الامتناع المتعمّد يُحسب مشاركة.','Out of 10. Participation counts votes and recorded night decisions. When voting as village or Mafia, participation and targeting opponents each count half. Village targets Mafia or serial killers. Mafia targets non-Mafia players. An explicit abstention counts as participation.')}</p></details>
    <ul class="player-ratings" role="list">${rows}</ul>${persuasionCard(review.persuasion)}${personal ? '<details><summary>'+t('تفاصيل أصواتي','My ballot history')+'</summary><ol>'+personal+'</ol></details>' : ''}</section>`;
}
