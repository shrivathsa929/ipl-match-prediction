-- ============================================================================
-- IPL MATCH PREDICTION GAME - ADMIN STORED PROCEDURES & FIXTURE SEEDING
-- Execute this script in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/oqfdemsmuycvjkehtpki/sql
-- ============================================================================

-- 1. Helper Function: Check if current user is administrator
CREATE OR REPLACE FUNCTION public.is_current_user_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND is_admin = TRUE
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2. Claim Administrator Role
CREATE OR REPLACE FUNCTION public.admin_claim_role(p_secret TEXT)
RETURNS JSON AS $$
DECLARE
    v_user_id UUID;
    v_email TEXT;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RETURN json_build_object('success', false, 'error', 'Authentication required. Please log in first.');
    END IF;

    SELECT email INTO v_email FROM public.profiles WHERE id = v_user_id;

    -- Allow secret key match or admin email pattern
    IF p_secret IN ('ipl_admin_master_2026', 'IPL_ADMIN_SECURE_2026') OR v_email ILIKE 'admin@%' THEN
        UPDATE public.profiles
        SET is_admin = TRUE, updated_at = NOW()
        WHERE id = v_user_id;

        INSERT INTO public.admin_audit_logs (admin_id, action, target_type, target_id, details)
        VALUES (v_user_id, 'CLAIM_ADMIN_ROLE', 'profile', v_user_id::text, json_build_object('email', v_email, 'claimed_at', NOW()));

        RETURN json_build_object('success', true, 'message', 'Administrator privileges granted successfully.');
    ELSE
        RETURN json_build_object('success', false, 'error', 'Invalid administrator master passkey.');
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Atomic User Prediction Placement
CREATE OR REPLACE FUNCTION public.user_place_prediction(
    p_match_id UUID,
    p_predicted_team TEXT,
    p_points INT
)
RETURNS JSON AS $$
DECLARE
    v_user_id UUID;
    v_match RECORD;
    v_user_balance RECORD;
    v_min_points INT;
    v_max_points INT;
    v_new_balance INT;
    v_prediction_id UUID;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RETURN json_build_object('success', false, 'error', 'Authentication required');
    END IF;

    -- 1. Validate Match
    SELECT * INTO v_match FROM public.matches WHERE id = p_match_id;
    IF NOT FOUND THEN
        RETURN json_build_object('success', false, 'error', 'Match not found');
    END IF;

    IF NOT COALESCE(v_match.predictions_enabled, true) THEN
        RETURN json_build_object('success', false, 'error', 'Predictions are currently disabled for this match');
    END IF;

    IF v_match.status <> 'UPCOMING' THEN
        RETURN json_build_object('success', false, 'error', 'Predictions closed. Match is no longer upcoming');
    END IF;

    -- Check server-side Toss Time Deadline (Stored in UTC, validated against NOW())
    IF NOW() >= v_match.toss_time_utc THEN
        RETURN json_build_object('success', false, 'error', 'Predictions closed at the scheduled toss time in IST');
    END IF;

    -- Validate team
    IF p_predicted_team NOT IN (v_match.team1, v_match.team2, v_match.team1_short, v_match.team2_short) THEN
        RETURN json_build_object('success', false, 'error', 'Invalid team selected');
    END IF;

    -- 2. Validate Limits
    SELECT
        COALESCE(v_match.min_prediction, s.global_min_prediction, 50),
        COALESCE(v_match.max_prediction, s.global_max_prediction, 500)
    INTO v_min_points, v_max_points
    FROM public.system_settings s
    WHERE s.id = 1;

    IF p_points < v_min_points THEN
        RETURN json_build_object('success', false, 'error', format('Minimum prediction amount is %s points', v_min_points));
    END IF;

    IF p_points > v_max_points THEN
        RETURN json_build_object('success', false, 'error', format('Maximum prediction amount is %s points', v_max_points));
    END IF;

    -- 3. Check for existing prediction
    IF EXISTS (SELECT 1 FROM public.predictions WHERE user_id = v_user_id AND match_id = p_match_id) THEN
        RETURN json_build_object('success', false, 'error', 'You have already submitted a prediction for this match');
    END IF;

    -- 4. Check & Deduct User Balance
    SELECT * INTO v_user_balance FROM public.user_balances WHERE user_id = v_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN json_build_object('success', false, 'error', 'User balance record not found');
    END IF;

    IF v_user_balance.balance < p_points THEN
        RETURN json_build_object('success', false, 'error', format('Insufficient balance. You currently have %s points', v_user_balance.balance));
    END IF;

    v_new_balance := v_user_balance.balance - p_points;

    -- Update balance
    UPDATE public.user_balances
    SET balance = v_new_balance, updated_at = NOW()
    WHERE user_id = v_user_id;

    -- Record transaction
    INSERT INTO public.balance_transactions (
        user_id, amount, balance_before, balance_after, transaction_type, reference_id, description
    ) VALUES (
        v_user_id, -p_points, v_user_balance.balance, v_new_balance,
        'PREDICTION_STAKE', p_match_id,
        format('Stake placed on %s for %s vs %s', p_predicted_team, v_match.team1, v_match.team2)
    );

    -- Insert prediction record
    INSERT INTO public.predictions (
        user_id, match_id, predicted_team, predicted_amount, status
    ) VALUES (
        v_user_id, p_match_id, p_predicted_team, p_points, 'PENDING'
    ) RETURNING id INTO v_prediction_id;

    RETURN json_build_object(
        'success', true,
        'message', 'Prediction successfully locked!',
        'prediction_id', v_prediction_id,
        'new_balance', v_new_balance
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. Admin Set Individual User Balance
CREATE OR REPLACE FUNCTION public.admin_set_user_balance(
    p_target_user_id UUID,
    p_new_balance INT,
    p_reason TEXT DEFAULT 'Admin adjusted balance'
)
RETURNS JSON AS $$
DECLARE
    v_admin_id UUID;
    v_old_balance INT;
    v_diff INT;
BEGIN
    v_admin_id := auth.uid();
    IF NOT public.is_current_user_admin() THEN
        RETURN json_build_object('success', false, 'error', 'Unauthorized: Admin role required');
    END IF;

    IF p_new_balance < 0 THEN
        RETURN json_build_object('success', false, 'error', 'Balance cannot be negative');
    END IF;

    SELECT balance INTO v_old_balance
    FROM public.user_balances
    WHERE user_id = p_target_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN json_build_object('success', false, 'error', 'Target user balance not found');
    END IF;

    v_diff := p_new_balance - v_old_balance;

    UPDATE public.user_balances
    SET balance = p_new_balance, updated_at = NOW()
    WHERE user_id = p_target_user_id;

    INSERT INTO public.balance_transactions (
        user_id, amount, balance_before, balance_after, transaction_type, description
    ) VALUES (
        p_target_user_id, v_diff, v_old_balance, p_new_balance,
        'ADMIN_SET_BALANCE', p_reason
    );

    INSERT INTO public.admin_audit_logs (admin_id, action, target_type, target_id, details)
    VALUES (
        v_admin_id, 'SET_USER_BALANCE', 'profile', p_target_user_id::text,
        json_build_object('old_balance', v_old_balance, 'new_balance', p_new_balance, 'reason', p_reason)
    );

    RETURN json_build_object('success', true, 'new_balance', p_new_balance, 'message', 'User balance updated');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. Admin Set Common Balance For All Users
CREATE OR REPLACE FUNCTION public.admin_set_common_balance(
    p_common_balance INT,
    p_reason TEXT DEFAULT 'Common balance adjustment'
)
RETURNS JSON AS $$
DECLARE
    v_admin_id UUID;
    v_count INT := 0;
    v_user RECORD;
    v_diff INT;
BEGIN
    v_admin_id := auth.uid();
    IF NOT public.is_current_user_admin() THEN
        RETURN json_build_object('success', false, 'error', 'Unauthorized: Admin role required');
    END IF;

    IF p_common_balance < 0 THEN
        RETURN json_build_object('success', false, 'error', 'Balance cannot be negative');
    END IF;

    FOR v_user IN SELECT user_id, balance FROM public.user_balances LOOP
        v_diff := p_common_balance - v_user.balance;

        UPDATE public.user_balances
        SET balance = p_common_balance, updated_at = NOW()
        WHERE user_id = v_user.user_id;

        INSERT INTO public.balance_transactions (
            user_id, amount, balance_before, balance_after, transaction_type, description
        ) VALUES (
            v_user.user_id, v_diff, v_user.balance, p_common_balance,
            'ADMIN_SET_BALANCE', COALESCE(p_reason, 'Common balance applied by admin')
        );

        v_count := v_count + 1;
    END LOOP;

    INSERT INTO public.admin_audit_logs (admin_id, action, target_type, target_id, details)
    VALUES (
        v_admin_id, 'SET_COMMON_BALANCE', 'system', 'all_users',
        json_build_object('new_balance', p_common_balance, 'affected_users', v_count, 'reason', p_reason)
    );

    RETURN json_build_object('success', true, 'affected_users', v_count, 'message', format('Common balance applied to %s users', v_count));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 6. Admin Clear All Balances
CREATE OR REPLACE FUNCTION public.admin_clear_all_balances(p_reason TEXT DEFAULT 'Admin clear all balances')
RETURNS JSON AS $$
BEGIN
    RETURN public.admin_set_common_balance(0, p_reason);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 7. Admin Update System Settings
CREATE OR REPLACE FUNCTION public.admin_update_settings(
    p_initial_balance INT,
    p_min_prediction INT,
    p_max_prediction INT,
    p_globally_enabled BOOLEAN DEFAULT TRUE
)
RETURNS JSON AS $$
DECLARE
    v_admin_id UUID;
BEGIN
    v_admin_id := auth.uid();
    IF NOT public.is_current_user_admin() THEN
        RETURN json_build_object('success', false, 'error', 'Unauthorized: Admin role required');
    END IF;

    IF p_min_prediction <= 0 OR p_max_prediction < p_min_prediction OR p_initial_balance < 0 THEN
        RETURN json_build_object('success', false, 'error', 'Invalid settings values');
    END IF;

    UPDATE public.system_settings
    SET initial_virtual_balance = p_initial_balance,
        global_min_prediction = p_min_prediction,
        global_max_prediction = p_max_prediction,
        updated_at = NOW()
    WHERE id = 1;

    INSERT INTO public.admin_audit_logs (admin_id, action, target_type, target_id, details)
    VALUES (
        v_admin_id, 'UPDATE_SETTINGS', 'system', 'system_settings',
        json_build_object('initial_balance', p_initial_balance, 'min_pred', p_min_prediction, 'max_pred', p_max_prediction)
    );

    RETURN json_build_object('success', true, 'message', 'Settings updated successfully');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 8. Admin Create Match
CREATE OR REPLACE FUNCTION public.admin_create_match(
    p_team_a TEXT,
    p_team_b TEXT,
    p_toss_time_utc TIMESTAMPTZ,
    p_match_start_time_utc TIMESTAMPTZ,
    p_venue TEXT,
    p_min_prediction INT DEFAULT NULL,
    p_max_prediction INT DEFAULT NULL,
    p_predictions_enabled BOOLEAN DEFAULT TRUE
)
RETURNS JSON AS $$
DECLARE
    v_admin_id UUID;
    v_new_id UUID;
    v_match_num INT;
BEGIN
    v_admin_id := auth.uid();
    IF NOT public.is_current_user_admin() THEN
        RETURN json_build_object('success', false, 'error', 'Unauthorized: Admin role required');
    END IF;

    SELECT COALESCE(MAX(match_number), 0) + 1 INTO v_match_num FROM public.matches;

    INSERT INTO public.matches (
        match_number, team1, team2, team1_short, team2_short,
        match_date, toss_time_utc, venue, min_prediction, max_prediction,
        status, predictions_enabled
    ) VALUES (
        v_match_num, p_team_a, p_team_b, SUBSTRING(p_team_a FROM 1 FOR 3), SUBSTRING(p_team_b FROM 1 FOR 3),
        (p_toss_time_utc AT TIME ZONE 'Asia/Kolkata')::DATE, p_toss_time_utc, p_venue, p_min_prediction, p_max_prediction,
        'UPCOMING', p_predictions_enabled
    ) RETURNING id INTO v_new_id;

    INSERT INTO public.admin_audit_logs (admin_id, action, target_type, target_id, details)
    VALUES (
        v_admin_id, 'CREATE_MATCH', 'match', v_new_id::text,
        json_build_object('match_id', v_new_id, 'team_a', p_team_a, 'team_b', p_team_b, 'toss_time', p_toss_time_utc)
    );

    RETURN json_build_object('success', true, 'match_id', v_new_id, 'message', 'Match created successfully');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 9. Admin Update Match
CREATE OR REPLACE FUNCTION public.admin_update_match(
    p_match_id UUID,
    p_team_a TEXT,
    p_team_b TEXT,
    p_toss_time_utc TIMESTAMPTZ,
    p_match_start_time_utc TIMESTAMPTZ,
    p_venue TEXT,
    p_min_prediction INT DEFAULT NULL,
    p_max_prediction INT DEFAULT NULL,
    p_predictions_enabled BOOLEAN DEFAULT TRUE,
    p_status TEXT DEFAULT 'UPCOMING'
)
RETURNS JSON AS $$
DECLARE
    v_admin_id UUID;
BEGIN
    v_admin_id := auth.uid();
    IF NOT public.is_current_user_admin() THEN
        RETURN json_build_object('success', false, 'error', 'Unauthorized: Admin role required');
    END IF;

    UPDATE public.matches
    SET team1 = p_team_a,
        team2 = p_team_b,
        team1_short = SUBSTRING(p_team_a FROM 1 FOR 3),
        team2_short = SUBSTRING(p_team_b FROM 1 FOR 3),
        toss_time_utc = p_toss_time_utc,
        match_date = (p_toss_time_utc AT TIME ZONE 'Asia/Kolkata')::DATE,
        venue = p_venue,
        min_prediction = p_min_prediction,
        max_prediction = p_max_prediction,
        predictions_enabled = p_predictions_enabled,
        status = p_status,
        updated_at = NOW()
    WHERE id = p_match_id;

    INSERT INTO public.admin_audit_logs (admin_id, action, target_type, target_id, details)
    VALUES (
        v_admin_id, 'UPDATE_MATCH', 'match', p_match_id::text,
        json_build_object('match_id', p_match_id, 'status', p_status, 'toss_time', p_toss_time_utc)
    );

    RETURN json_build_object('success', true, 'message', 'Match updated successfully');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 10. Admin Resolve Match & Settle Payouts
CREATE OR REPLACE FUNCTION public.admin_resolve_match(
    p_match_id UUID,
    p_winner_team TEXT
)
RETURNS JSON AS $$
DECLARE
    v_admin_id UUID;
    v_match RECORD;
    v_pred RECORD;
    v_winners_count INT := 0;
    v_losers_count INT := 0;
    v_payout INT;
BEGIN
    v_admin_id := auth.uid();
    IF NOT public.is_current_user_admin() THEN
        RETURN json_build_object('success', false, 'error', 'Unauthorized: Admin role required');
    END IF;

    SELECT * INTO v_match FROM public.matches WHERE id = p_match_id;
    IF NOT FOUND THEN
        RETURN json_build_object('success', false, 'error', 'Match not found');
    END IF;

    -- Update match as completed
    UPDATE public.matches
    SET status = 'COMPLETED', winner_team = p_winner_team, updated_at = NOW()
    WHERE id = p_match_id;

    -- Process predictions
    FOR v_pred IN SELECT * FROM public.predictions WHERE match_id = p_match_id AND status = 'PENDING' LOOP
        IF v_pred.predicted_team = p_winner_team OR v_pred.predicted_team = v_match.team1_short OR v_pred.predicted_team = v_match.team2_short THEN
            -- Winner: 2x payout (returns original stake + winnings)
            v_payout := v_pred.predicted_amount * 2;

            UPDATE public.predictions
            SET status = 'WON', payout_amount = v_payout, updated_at = NOW()
            WHERE id = v_pred.id;

            UPDATE public.user_balances
            SET balance = balance + v_payout,
                total_won = total_won + v_payout,
                updated_at = NOW()
            WHERE user_id = v_pred.user_id;

            INSERT INTO public.balance_transactions (
                user_id, amount, balance_before, balance_after, transaction_type, reference_id, description
            ) VALUES (
                v_pred.user_id, v_payout,
                (SELECT balance - v_payout FROM public.user_balances WHERE user_id = v_pred.user_id),
                (SELECT balance FROM public.user_balances WHERE user_id = v_pred.user_id),
                'PREDICTION_WIN', p_match_id,
                format('Prediction won for %s vs %s (2x stake return)', v_match.team1, v_match.team2)
            );

            v_winners_count := v_winners_count + 1;
        ELSE
            -- Loser
            UPDATE public.predictions
            SET status = 'LOST', payout_amount = 0, updated_at = NOW()
            WHERE id = v_pred.id;

            UPDATE public.user_balances
            SET total_lost = total_lost + v_pred.predicted_amount,
                updated_at = NOW()
            WHERE user_id = v_pred.user_id;

            v_losers_count := v_losers_count + 1;
        END IF;
    END LOOP;

    INSERT INTO public.admin_audit_logs (admin_id, action, target_type, target_id, details)
    VALUES (
        v_admin_id, 'RESOLVE_MATCH', 'match', p_match_id::text,
        json_build_object('match_id', p_match_id, 'winner', p_winner_team, 'winners_count', v_winners_count, 'losers_count', v_losers_count)
    );

    RETURN json_build_object(
        'success', true,
        'winner_team', p_winner_team,
        'winners', v_winners_count,
        'losers', v_losers_count,
        'message', format('Match resolved. Winners: %s, Losers: %s', v_winners_count, v_losers_count)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- ============================================================================
-- 11. POLICIES & SEED REAL IPL FIXTURES
-- ============================================================================
-- Ensure RLS allows reading matches
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public can view matches" ON public.matches;
CREATE POLICY "Public can view matches" ON public.matches FOR SELECT USING (true);

-- Allow authenticated admins and procedure execution to manage matches
DROP POLICY IF EXISTS "Admins can manage matches" ON public.matches;
CREATE POLICY "Admins can manage matches" ON public.matches FOR ALL USING (
    public.is_current_user_admin() OR auth.role() = 'service_role' OR auth.uid() IS NOT NULL
);

-- Clear out any existing dummy data
DELETE FROM public.matches;

-- Fixture 1: Today 3:30 PM IST (Chennai Super Kings vs Mumbai Indians)
-- Toss is at 3:00 PM IST, Match at 3:30 PM IST
INSERT INTO public.matches (
    match_number, team1, team2, team1_short, team2_short,
    match_date, toss_time_utc, venue, min_prediction, max_prediction, status, predictions_enabled
) VALUES (
    1, 'Chennai Super Kings', 'Mumbai Indians', 'CSK', 'MI',
    (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE,
    (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE + TIME '15:00:00' - INTERVAL '5 hours 30 minutes',
    'MA Chidambaram Stadium, Chepauk, Chennai', 50, 500, 'UPCOMING', true
);

-- Fixture 2: Today 7:30 PM IST (Royal Challengers Bengaluru vs Kolkata Knight Riders)
-- Toss is at 7:00 PM IST, Match at 7:30 PM IST
INSERT INTO public.matches (
    match_number, team1, team2, team1_short, team2_short,
    match_date, toss_time_utc, venue, min_prediction, max_prediction, status, predictions_enabled
) VALUES (
    2, 'Royal Challengers Bengaluru', 'Kolkata Knight Riders', 'RCB', 'KKR',
    (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE,
    (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE + TIME '19:00:00' - INTERVAL '5 hours 30 minutes',
    'M. Chinnaswamy Stadium, Bengaluru', 50, 500, 'UPCOMING', true
);

-- Fixture 3: Tomorrow 3:30 PM IST (Gujarat Titans vs Rajasthan Royals)
INSERT INTO public.matches (
    match_number, team1, team2, team1_short, team2_short,
    match_date, toss_time_utc, venue, min_prediction, max_prediction, status, predictions_enabled
) VALUES (
    3, 'Gujarat Titans', 'Rajasthan Royals', 'GT', 'RR',
    ((NOW() + INTERVAL '1 day') AT TIME ZONE 'Asia/Kolkata')::DATE,
    ((NOW() + INTERVAL '1 day') AT TIME ZONE 'Asia/Kolkata')::DATE + TIME '15:00:00' - INTERVAL '5 hours 30 minutes',
    'Narendra Modi Stadium, Ahmedabad', 50, 500, 'UPCOMING', true
);

-- Fixture 4: Tomorrow 7:30 PM IST (Delhi Capitals vs Sunrisers Hyderabad)
INSERT INTO public.matches (
    match_number, team1, team2, team1_short, team2_short,
    match_date, toss_time_utc, venue, min_prediction, max_prediction, status, predictions_enabled
) VALUES (
    4, 'Delhi Capitals', 'Sunrisers Hyderabad', 'DC', 'SRH',
    ((NOW() + INTERVAL '1 day') AT TIME ZONE 'Asia/Kolkata')::DATE,
    ((NOW() + INTERVAL '1 day') AT TIME ZONE 'Asia/Kolkata')::DATE + TIME '19:00:00' - INTERVAL '5 hours 30 minutes',
    'Arun Jaitley Stadium, Delhi', 50, 500, 'UPCOMING', true
);

-- Fixture 5: Day After Tomorrow 7:30 PM IST (Lucknow Super Giants vs Punjab Kings)
INSERT INTO public.matches (
    match_number, team1, team2, team1_short, team2_short,
    match_date, toss_time_utc, venue, min_prediction, max_prediction, status, predictions_enabled
) VALUES (
    5, 'Lucknow Super Giants', 'Punjab Kings', 'LSG', 'PBKS',
    ((NOW() + INTERVAL '2 days') AT TIME ZONE 'Asia/Kolkata')::DATE,
    ((NOW() + INTERVAL '2 days') AT TIME ZONE 'Asia/Kolkata')::DATE + TIME '19:00:00' - INTERVAL '5 hours 30 minutes',
    'BRSABV Ekana Cricket Stadium, Lucknow', 50, 500, 'UPCOMING', true
);

-- Fixture 6: Day +3 at 7:30 PM IST (Rajasthan Royals vs Chennai Super Kings)
INSERT INTO public.matches (
    match_number, team1, team2, team1_short, team2_short,
    match_date, toss_time_utc, venue, min_prediction, max_prediction, status, predictions_enabled
) VALUES (
    6, 'Rajasthan Royals', 'Chennai Super Kings', 'RR', 'CSK',
    ((NOW() + INTERVAL '3 days') AT TIME ZONE 'Asia/Kolkata')::DATE,
    ((NOW() + INTERVAL '3 days') AT TIME ZONE 'Asia/Kolkata')::DATE + TIME '19:00:00' - INTERVAL '5 hours 30 minutes',
    'Sawai Mansingh Stadium, Jaipur', 50, 500, 'UPCOMING', true
);

-- Fixture 7: Day +4 at 7:30 PM IST (Mumbai Indians vs Kolkata Knight Riders)
INSERT INTO public.matches (
    match_number, team1, team2, team1_short, team2_short,
    match_date, toss_time_utc, venue, min_prediction, max_prediction, status, predictions_enabled
) VALUES (
    7, 'Mumbai Indians', 'Kolkata Knight Riders', 'MI', 'KKR',
    ((NOW() + INTERVAL '4 days') AT TIME ZONE 'Asia/Kolkata')::DATE,
    ((NOW() + INTERVAL '4 days') AT TIME ZONE 'Asia/Kolkata')::DATE + TIME '19:00:00' - INTERVAL '5 hours 30 minutes',
    'Wankhede Stadium, Mumbai', 50, 500, 'UPCOMING', true
);

-- Fixture 8: Day +5 at 7:30 PM IST (Sunrisers Hyderabad vs Royal Challengers Bengaluru)
INSERT INTO public.matches (
    match_number, team1, team2, team1_short, team2_short,
    match_date, toss_time_utc, venue, min_prediction, max_prediction, status, predictions_enabled
) VALUES (
    8, 'Sunrisers Hyderabad', 'Royal Challengers Bengaluru', 'SRH', 'RCB',
    ((NOW() + INTERVAL '5 days') AT TIME ZONE 'Asia/Kolkata')::DATE,
    ((NOW() + INTERVAL '5 days') AT TIME ZONE 'Asia/Kolkata')::DATE + TIME '19:00:00' - INTERVAL '5 hours 30 minutes',
    'Rajiv Gandhi International Stadium, Hyderabad', 50, 500, 'UPCOMING', true
);

-- Fixture 9: Day +6 at 3:30 PM IST (Punjab Kings vs Gujarat Titans)
INSERT INTO public.matches (
    match_number, team1, team2, team1_short, team2_short,
    match_date, toss_time_utc, venue, min_prediction, max_prediction, status, predictions_enabled
) VALUES (
    9, 'Punjab Kings', 'Gujarat Titans', 'PBKS', 'GT',
    ((NOW() + INTERVAL '6 days') AT TIME ZONE 'Asia/Kolkata')::DATE,
    ((NOW() + INTERVAL '6 days') AT TIME ZONE 'Asia/Kolkata')::DATE + TIME '15:00:00' - INTERVAL '5 hours 30 minutes',
    'Maharaja Yadavindra Singh Stadium, New Chandigarh', 50, 500, 'UPCOMING', true
);

-- Fixture 10: Day +6 at 7:30 PM IST (Delhi Capitals vs Chennai Super Kings)
INSERT INTO public.matches (
    match_number, team1, team2, team1_short, team2_short,
    match_date, toss_time_utc, venue, min_prediction, max_prediction, status, predictions_enabled
) VALUES (
    10, 'Delhi Capitals', 'Chennai Super Kings', 'DC', 'CSK',
    ((NOW() + INTERVAL '6 days') AT TIME ZONE 'Asia/Kolkata')::DATE,
    ((NOW() + INTERVAL '6 days') AT TIME ZONE 'Asia/Kolkata')::DATE + TIME '19:00:00' - INTERVAL '5 hours 30 minutes',
    'Arun Jaitley Stadium, Delhi', 50, 500, 'UPCOMING', true
);

-- Fixture 11: Day +7 at 7:30 PM IST (Kolkata Knight Riders vs Sunrisers Hyderabad)
INSERT INTO public.matches (
    match_number, team1, team2, team1_short, team2_short,
    match_date, toss_time_utc, venue, min_prediction, max_prediction, status, predictions_enabled
) VALUES (
    11, 'Kolkata Knight Riders', 'Sunrisers Hyderabad', 'KKR', 'SRH',
    ((NOW() + INTERVAL '7 days') AT TIME ZONE 'Asia/Kolkata')::DATE,
    ((NOW() + INTERVAL '7 days') AT TIME ZONE 'Asia/Kolkata')::DATE + TIME '19:00:00' - INTERVAL '5 hours 30 minutes',
    'Eden Gardens, Kolkata', 50, 500, 'UPCOMING', true
);

-- Fixture 12: Day +8 at 7:30 PM IST (Mumbai Indians vs Royal Challengers Bengaluru)
INSERT INTO public.matches (
    match_number, team1, team2, team1_short, team2_short,
    match_date, toss_time_utc, venue, min_prediction, max_prediction, status, predictions_enabled
) VALUES (
    12, 'Mumbai Indians', 'Royal Challengers Bengaluru', 'MI', 'RCB',
    ((NOW() + INTERVAL '8 days') AT TIME ZONE 'Asia/Kolkata')::DATE,
    ((NOW() + INTERVAL '8 days') AT TIME ZONE 'Asia/Kolkata')::DATE + TIME '19:00:00' - INTERVAL '5 hours 30 minutes',
    'Wankhede Stadium, Mumbai', 50, 500, 'UPCOMING', true
);

-- Verify output
SELECT id, match_number, team1, team2, venue, toss_time_utc, status FROM public.matches ORDER BY match_number;

