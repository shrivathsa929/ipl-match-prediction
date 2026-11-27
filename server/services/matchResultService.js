/**
 * Match Result Fetcher Service
 * Automatically fetches completed match results and winner outcomes from the internet
 * (CricketData.org, Cricinfo RSS, Cricbuzz or open web APIs) and resolves predictions.
 * Supports both Standard Predictions (2x payout on win) and Power Cards (Double balance on win, deduct half on loss).
 */

const { supabaseAdmin } = require('../supabaseClient');

/**
 * Normalizes team name to match franchise names
 */
function normalizeTeamName(rawName, team1, team2) {
  if (!rawName) return null;
  const clean = rawName.toLowerCase();
  const t1Clean = (team1 || '').toLowerCase();
  const t2Clean = (team2 || '').toLowerCase();

  if (clean.includes(t1Clean) || (t1Clean && t1Clean.includes(clean))) return team1;
  if (clean.includes(t2Clean) || (t2Clean && t2Clean.includes(clean))) return team2;

  // Check common acronyms
  if (clean.includes('csk') && t1Clean.includes('chennai')) return team1;
  if (clean.includes('csk') && t2Clean.includes('chennai')) return team2;
  if (clean.includes('mi') && t1Clean.includes('mumbai')) return team1;
  if (clean.includes('mi') && t2Clean.includes('mumbai')) return team2;
  if (clean.includes('rcb') && t1Clean.includes('bengaluru')) return team1;
  if (clean.includes('rcb') && t2Clean.includes('bengaluru')) return team2;
  if (clean.includes('kkr') && t1Clean.includes('kolkata')) return team1;
  if (clean.includes('kkr') && t2Clean.includes('kolkata')) return team2;
  if (clean.includes('gt') && t1Clean.includes('gujarat')) return team1;
  if (clean.includes('gt') && t2Clean.includes('gujarat')) return team2;
  if (clean.includes('rr') && t1Clean.includes('rajasthan')) return team1;
  if (clean.includes('rr') && t2Clean.includes('rajasthan')) return team2;
  if (clean.includes('srh') && t1Clean.includes('hyderabad')) return team1;
  if (clean.includes('srh') && t2Clean.includes('hyderabad')) return team2;
  if (clean.includes('dc') && t1Clean.includes('delhi')) return team1;
  if (clean.includes('dc') && t2Clean.includes('delhi')) return team2;
  if (clean.includes('lsg') && t1Clean.includes('lucknow')) return team1;
  if (clean.includes('lsg') && t2Clean.includes('lucknow')) return team2;
  if (clean.includes('pbks') && t1Clean.includes('punjab')) return team1;
  if (clean.includes('pbks') && t2Clean.includes('punjab')) return team2;

  return null;
}

/**
 * Checks external internet sources for a match outcome
 */
async function fetchWinnerFromInternet(match) {
  const team1 = match.team1;
  const team2 = match.team2;

  // 1. Check CricketData.org if API key is present
  const apiKey = process.env.CRICKET_DATA_API_KEY;
  if (apiKey) {
    try {
      const res = await fetch(`https://api.cricapi.com/v1/matches?apikey=${apiKey}&offset=0`);
      const data = await res.json();
      if (data?.status === 'success' && Array.isArray(data.data)) {
        for (const item of data.data) {
          const matchStr = (item.name || '').toLowerCase();
          if (
            (matchStr.includes(team1.toLowerCase()) || matchStr.includes((match.team1_short || '').toLowerCase())) &&
            (matchStr.includes(team2.toLowerCase()) || matchStr.includes((match.team2_short || '').toLowerCase()))
          ) {
            if (item.matchEnded && item.status) {
              const statusLower = item.status.toLowerCase();
              if (statusLower.includes('won by') || statusLower.includes('winner')) {
                const detectedWinner = normalizeTeamName(statusLower, team1, team2);
                if (detectedWinner) {
                  return {
                    completed: true,
                    winner: detectedWinner,
                    summary: item.status,
                    source: 'CricketData.org'
                  };
                }
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn('[INTERNET RESULT] CricketData check error:', err.message);
    }
  }

  // 2. Check Cricinfo RSS live scores feed
  try {
    const res = await fetch('https://static.cricinfo.com/rss/livescores.xml');
    const xml = await res.text();
    const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];

    for (const item of items) {
      const title = ((item.match(/<title>(.*?)<\/title>/) || [])[1] || '').toLowerCase();
      const desc = ((item.match(/<description>(.*?)<\/description>/) || [])[1] || '').toLowerCase();
      const text = `${title} ${desc}`;

      if (
        (text.includes(team1.toLowerCase()) || text.includes((match.team1_short || '').toLowerCase())) &&
        (text.includes(team2.toLowerCase()) || text.includes((match.team2_short || '').toLowerCase()))
      ) {
        if (text.includes('won by') || text.includes('beat')) {
          const detectedWinner = normalizeTeamName(text, team1, team2);
          if (detectedWinner) {
            return {
              completed: true,
              winner: detectedWinner,
              summary: desc,
              source: 'ESPNcricinfo'
            };
          }
        }
      }
    }
  } catch (err) {
    console.warn('[INTERNET RESULT] Cricinfo feed check error:', err.message);
  }

  return { completed: false, winner: null };
}

/**
 * Resolves a match and automatically processes user balance winning credits and loss records
 * Handles both Standard bets (2x payout) and Power Cards (Double balance on win, half deducted on loss)
 */
async function resolveMatchWithWinner(matchId, winnerTeam, summary = 'Resolved outcome') {
  console.log(`[MATCH RESOLUTION] Resolving Match ${matchId} with Winner: ${winnerTeam}`);

  // 1. Mark match COMPLETED
  await supabaseAdmin
    .from('matches')
    .update({
      status: 'COMPLETED',
      winner_team: winnerTeam,
      updated_at: new Date().toISOString()
    })
    .eq('id', matchId);

  // Fetch match details
  const { data: match } = await supabaseAdmin
    .from('matches')
    .select('*')
    .eq('id', matchId)
    .single();

  const team1Short = match?.team1_short || '';
  const team2Short = match?.team2_short || '';

  // Process all pending predictions
  const { data: predictions } = await supabaseAdmin
    .from('predictions')
    .select('*')
    .eq('match_id', matchId)
    .eq('status', 'PENDING');

  let wonCount = 0;
  let lostCount = 0;
  let cardCount = 0;

  for (const pred of (predictions || [])) {
    const isWinner =
      pred.predicted_team === winnerTeam ||
      (winnerTeam === match?.team1 && pred.predicted_team === team1Short) ||
      (winnerTeam === match?.team2 && pred.predicted_team === team2Short);

    const isCard = pred.is_card === true || pred.points === 0 || pred.predicted_amount === 0;

    // Fetch latest user balance
    const { data: ub } = await supabaseAdmin
      .from('user_balances')
      .select('balance, total_won, total_lost')
      .eq('user_id', pred.user_id)
      .single();

    const currentBal = ub?.balance ?? 0;

    if (isCard) {
      cardCount++;
      // ==========================================
      // POWER CARD RULE:
      // - WON: Double the balance! (Balance x 2)
      // - LOST: Deduct half of the balance! (-50%)
      // ==========================================
      if (isWinner) {
        // Balance doubles! Payout is equal to current balance (or minimum 100 if balance is 0)
        const payout = currentBal > 0 ? currentBal : 100;
        const newBal = currentBal + payout; // Doubled!

        await supabaseAdmin
          .from('predictions')
          .update({
            status: 'WON',
            points: payout,
            payout_amount: payout,
            updated_at: new Date().toISOString()
          })
          .eq('id', pred.id);

        await supabaseAdmin
          .from('user_balances')
          .update({
            balance: newBal,
            total_won: (ub?.total_won || 0) + payout,
            updated_at: new Date().toISOString()
          })
          .eq('user_id', pred.user_id);

        await supabaseAdmin
          .from('balance_transactions')
          .insert([{
            user_id: pred.user_id,
            amount: payout,
            balance_before: currentBal,
            balance_after: newBal,
            transaction_type: 'POWER_CARD_WIN',
            match_id: matchId,
            description: `🃏 POWER CARD WIN on ${winnerTeam}! Balance doubled from ${currentBal} to ${newBal} pts (+${payout} pts)`
          }]);

        wonCount++;
      } else {
        // Half balance is deducted!
        const deduction = Math.floor(currentBal / 2);
        const newBal = currentBal - deduction;

        await supabaseAdmin
          .from('predictions')
          .update({
            status: 'LOST',
            payout_amount: 0,
            updated_at: new Date().toISOString()
          })
          .eq('id', pred.id);

        await supabaseAdmin
          .from('user_balances')
          .update({
            balance: newBal,
            total_lost: (ub?.total_lost || 0) + deduction,
            updated_at: new Date().toISOString()
          })
          .eq('user_id', pred.user_id);

        await supabaseAdmin
          .from('balance_transactions')
          .insert([{
            user_id: pred.user_id,
            amount: -deduction,
            balance_before: currentBal,
            balance_after: newBal,
            transaction_type: 'POWER_CARD_LOSS',
            match_id: matchId,
            description: `🃏 POWER CARD LOSS on ${pred.predicted_team}! Half balance deducted (-${deduction} pts, new balance: ${newBal} pts)`
          }]);

        lostCount++;
      }
    } else {
      // ==========================================
      // STANDARD PREDICTION RULE:
      // - WON: Receive 2x stake back (stake + win)
      // - LOST: Stake already deducted when bet placed
      // ==========================================
      const stake = pred.points || pred.predicted_amount || 0;

      if (isWinner) {
        const payout = stake * 2;
        const newBal = currentBal + payout;

        await supabaseAdmin
          .from('predictions')
          .update({
            status: 'WON',
            payout_amount: payout,
            updated_at: new Date().toISOString()
          })
          .eq('id', pred.id);

        await supabaseAdmin
          .from('user_balances')
          .update({
            balance: newBal,
            total_won: (ub?.total_won || 0) + payout,
            updated_at: new Date().toISOString()
          })
          .eq('user_id', pred.user_id);

        await supabaseAdmin
          .from('balance_transactions')
          .insert([{
            user_id: pred.user_id,
            amount: payout,
            balance_before: currentBal,
            balance_after: newBal,
            transaction_type: 'PREDICTION_WIN',
            match_id: matchId,
            description: `Won prediction on ${winnerTeam} (+${payout} pts credited)`
          }]);

        wonCount++;
      } else {
        await supabaseAdmin
          .from('predictions')
          .update({
            status: 'LOST',
            payout_amount: 0,
            updated_at: new Date().toISOString()
          })
          .eq('id', pred.id);

        await supabaseAdmin
          .from('user_balances')
          .update({
            total_lost: (ub?.total_lost || 0) + stake,
            updated_at: new Date().toISOString()
          })
          .eq('user_id', pred.user_id);

        lostCount++;
      }
    }
  }

  // Audit Log
  await supabaseAdmin
    .from('admin_audit_logs')
    .insert([{
      action: 'RESOLVE_MATCH',
      details: {
        match_id: matchId,
        winner: winnerTeam,
        summary,
        total_predictions: (predictions || []).length,
        won_count: wonCount,
        lost_count: lostCount,
        cards_resolved: cardCount
      }
    }]);

  console.log(`[MATCH RESOLUTION] Match ${matchId} completed: ${wonCount} won, ${lostCount} lost (${cardCount} Power Cards resolved).`);
  return {
    success: true,
    matchId,
    winner: winnerTeam,
    wonCount,
    lostCount,
    cardCount
  };
}

/**
 * Checks all active matches past toss time and resolves if winner is found on the internet
 */
async function autoCheckAndResolveFromInternet() {
  let resolvedCount = 0;
  try {
    const { data: inProgressMatches } = await supabaseAdmin
      .from('matches')
      .select('*')
      .in('status', ['UPCOMING', 'IN_PROGRESS', 'LIVE', 'TOSS_COMPLETED'])
      .order('toss_time_utc', { ascending: true });

    if (!inProgressMatches || inProgressMatches.length === 0) return { resolved: 0 };

    const now = new Date();

    for (const match of inProgressMatches) {
      const tossTime = new Date(match.toss_time_utc);
      // Only check if match has started or toss time has passed
      if (now > tossTime) {
        const result = await fetchWinnerFromInternet(match);
        if (result.completed && result.winner) {
          console.log(`[INTERNET DETECTED] Winner found for ${match.team1} vs ${match.team2}: ${result.winner} (${result.source})`);
          await resolveMatchWithWinner(match.id, result.winner, `${result.source}: ${result.summary}`);
          resolvedCount++;
        }
      }
    }
  } catch (err) {
    console.error('[INTERNET RESULT CRON] Error checking internet match outcomes:', err.message);
  }
  return { resolved: resolvedCount };
}

module.exports = {
  fetchWinnerFromInternet,
  resolveMatchWithWinner,
  autoCheckAndResolveFromInternet,
  normalizeTeamName
};
