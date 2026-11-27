-- ============================================================================
-- IPL MATCH PREDICTION GAME - ADMIN FUNCTIONS & ATOMIC RPC PROCEDURES
-- ============================================================================

-- 1. Helper Function: Check if caller is admin
CREATE OR REPLACE FUNCTION public.is_current_user_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND is_admin = TRUE
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2. Claim Admin Role (using setup secret or admin email)
CREATE OR REPLACE FUNCTION public.admin_claim_role(p_secret TEXT)
RETURNS JSON AS $$
DECLARE
    v_user_id UUID;
    v_email TEXT;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RETURN json_build_object('success', false, 'message', 'Authentication required');
    END IF;

    SELECT email INTO v_email FROM public.profiles WHERE id = v_user_id;

    -- Allow if secret matches OR if user email is admin@ipl.com
    IF p_secret = 'IPL_ADMIN_SECURE_2026' OR v_email ILIKE 'admin@ipl%' THEN
        UPDATE public.profiles
        SET is_admin = TRUE, updated_at = NOW()
        WHERE id = v_user_id;

        INSERT INTO public.admin_audit_logs (admin_id, action, target_user_id, details)
        VALUES (v_user_id, 'CLAIM_ADMIN_ROLE', v_user_id, json_build_object('email', v_email));

        RETURN json_build_object('success', true, 'message', 'Admin privileges granted');
    ELSE
        RETURN json_build_object('success', false, 'message', 'Invalid admin setup passkey');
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

    IF NOT v_match.predictions_enabled THEN
        RETURN json_build_object('success', false, 'error', 'Predictions are currently disabled for this match');
    END IF;

    IF v_match.status <> 'UPCOMING' THEN
        RETURN json_build_object('success', false, 'error', 'Predictions closed. Match is no longer upcoming');
    END IF;

    -- Check server-side Toss Time Deadline (Stored in UTC, validated against NOW())
    IF NOW() >= v_match.toss_time_utc THEN
        RETURN json_build_object('success', false, 'error', 'Predictions for this match closed at the scheduled toss time');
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

    -- 3. Check for Existing Prediction
    IF EXISTS (SELECT 1 FROM public.predictions WHERE user_id = v_user_id AND match_id = p_match_id) THEN
        RETURN json_build_object('success', false, 'error', 'You have already submitted a prediction for this match');
    END IF;

    -- 4. Check Balance
    SELECT * INTO v_user_balance FROM public.user_balances WHERE user_id = v_user_id FOR UPDATE;
    IF NOT FOUND OR v_user_balance.balance < p_points THEN
        RETURN json_build_object('success', false, 'error', 'Insufficient virtual points balance');
    END IF;

    -- 5. Deduct Balance & Record Prediction Atomically
    v_new_balance := v_user_balance.balance - p_points;

    UPDATE public.user_balances
    SET balance = v_new_balance, updated_at = NOW()
    WHERE user_id = v_user_id;

    INSERT INTO public.predictions (user_id, match_id, predicted_team, points, status, submitted_at)
    VALUES (v_user_id, p_match_id, p_predicted_team, p_points, 'PENDING', NOW());

    INSERT INTO public.balance_transactions (
        user_id, amount, balance_before, balance_after, transaction_type, match_id, description
    ) VALUES (
        v_user_id, -p_points, v_user_balance.balance, v_new_balance,
        'PREDICTION_PLACED', p_match_id,
        format('Prediction placed on %s for %s points', p_predicted_team, p_points)
    );

    RETURN json_build_object(
        'success', true,
        'message', 'Prediction successfully submitted',
        'new_balance', v_new_balance
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. Admin Set Individual User Balance
CREATE OR REPLACE FUNCTION public.admin_set_user_balance(
    p_target_user_id UUID,
    p_new_balance INT,
    p_reason TEXT DEFAULT 'Admin balance adjustment'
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

    SELECT balance INTO v_old_balance FROM public.user_balances WHERE user_id = p_target_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN json_build_object('success', false, 'error', 'Target user balance record not found');
    END IF;

    v_diff := p_new_balance - v_old_balance;

    UPDATE public.user_balances
    SET balance = p_new_balance, updated_at = NOW()
    WHERE user_id = p_target_user_id;

    INSERT INTO public.balance_transactions (
        user_id, amount, balance_before, balance_after, transaction_type, description
    ) VALUES (
        p_target_user_id, v_diff, v_old_balance, p_new_balance,
        'ADMIN_SET_BALANCE', COALESCE(p_reason, 'Admin balance adjustment')
    );

    INSERT INTO public.admin_audit_logs (admin_id, action, target_user_id, details)
    VALUES (
        v_admin_id, 'SET_USER_BALANCE', p_target_user_id,
        json_build_object('old_balance', v_old_balance, 'new_balance', p_new_balance, 'reason', p_reason)
    );

    RETURN json_build_object('success', true, 'message', 'User balance updated successfully');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. Admin Set Common Balance for All Users
CREATE OR REPLACE FUNCTION public.admin_set_common_balance(
    p_new_balance INT,
    p_reason TEXT DEFAULT 'Admin common balance reset'
)
RETURNS JSON AS $$
DECLARE
    v_admin_id UUID;
    v_user RECORD;
    v_count INT := 0;
    v_diff INT;
BEGIN
    v_admin_id := auth.uid();
    IF NOT public.is_current_user_admin() THEN
        RETURN json_build_object('success', false, 'error', 'Unauthorized: Admin role required');
    END IF;

    IF p_new_balance < 0 THEN
        RETURN json_build_object('success', false, 'error', 'Balance cannot be negative');
    END IF;

    FOR v_user IN
        SELECT b.user_id, b.balance
        FROM public.user_balances b
        JOIN public.profiles p ON p.id = b.user_id
        WHERE p.is_admin = FALSE
    LOOP
        v_diff := p_new_balance - v_user.balance;

        UPDATE public.user_balances
        SET balance = p_new_balance, updated_at = NOW()
        WHERE user_id = v_user.user_id;

        INSERT INTO public.balance_transactions (
            user_id, amount, balance_before, balance_after, transaction_type, description
        ) VALUES (
            v_user.user_id, v_diff, v_user.balance, p_new_balance,
            'ADMIN_SET_BALANCE', COALESCE(p_reason, 'Common balance applied by admin')
        );

        v_count := v_count + 1;
    END LOOP;

    INSERT INTO public.admin_audit_logs (admin_id, action, details)
    VALUES (
        v_admin_id, 'SET_COMMON_BALANCE',
        json_build_object('new_balance', p_new_balance, 'affected_users', v_count, 'reason', p_reason)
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
    p_max_prediction INT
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

    INSERT INTO public.admin_audit_logs (admin_id, action, details)
    VALUES (
        v_admin_id, 'UPDATE_SETTINGS',
        json_build_object('initial_balance', p_initial_balance, 'min_pred', p_min_prediction, 'max_pred', p_max_prediction)
    );

    RETURN json_build_object('success', true, 'message', 'Settings updated successfully');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 8. Admin Create Match
CREATE OR REPLACE FUNCTION public.admin_create_match(
    p_match_number INT,
    p_team1 TEXT,
    p_team2 TEXT,
    p_team1_short TEXT,
    p_team2_short TEXT,
    p_match_date DATE,
    p_toss_time_utc TIMESTAMPTZ,
    p_venue TEXT,
    p_min_prediction INT DEFAULT NULL,
    p_max_prediction INT DEFAULT NULL
)
RETURNS JSON AS $$
DECLARE
    v_admin_id UUID;
    v_new_id UUID;
BEGIN
    v_admin_id := auth.uid();
    IF NOT public.is_current_user_admin() THEN
        RETURN json_build_object('success', false, 'error', 'Unauthorized: Admin role required');
    END IF;

    INSERT INTO public.matches (
        match_number, team1, team2, team1_short, team2_short,
        match_date, toss_time_utc, venue, min_prediction, max_prediction, status
    ) VALUES (
        p_match_number, p_team1, p_team2, p_team1_short, p_team2_short,
        p_match_date, p_toss_time_utc, p_venue, p_min_prediction, p_max_prediction, 'UPCOMING'
    ) RETURNING id INTO v_new_id;

    INSERT INTO public.admin_audit_logs (admin_id, action, details)
    VALUES (
        v_admin_id, 'CREATE_MATCH',
        json_build_object('match_id', v_new_id, 'team1', p_team1, 'team2', p_team2, 'toss_time', p_toss_time_utc)
    );

    RETURN json_build_object('success', true, 'match_id', v_new_id, 'message', 'Match created successfully');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 9. Admin Update Match
CREATE OR REPLACE FUNCTION public.admin_update_match(
    p_match_id UUID,
    p_team1 TEXT,
    p_team2 TEXT,
    p_team1_short TEXT,
    p_team2_short TEXT,
    p_match_date DATE,
    p_toss_time_utc TIMESTAMPTZ,
    p_venue TEXT,
    p_status TEXT,
    p_predictions_enabled BOOLEAN,
    p_min_prediction INT DEFAULT NULL,
    p_max_prediction INT DEFAULT NULL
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
    SET team1 = p_team1,
        team2 = p_team2,
        team1_short = p_team1_short,
        team2_short = p_team2_short,
        match_date = p_match_date,
        toss_time_utc = p_toss_time_utc,
        venue = p_venue,
        status = p_status,
        predictions_enabled = p_predictions_enabled,
        min_prediction = p_min_prediction,
        max_prediction = p_max_prediction,
        updated_at = NOW()
    WHERE id = p_match_id;

    INSERT INTO public.admin_audit_logs (admin_id, action, details)
    VALUES (
        v_admin_id, 'UPDATE_MATCH',
        json_build_object('match_id', p_match_id, 'status', p_status, 'predictions_enabled', p_predictions_enabled)
    );

    RETURN json_build_object('success', true, 'message', 'Match updated successfully');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 10. Admin Resolve Match & Settle Predictions
CREATE OR REPLACE FUNCTION public.admin_resolve_match(
    p_match_id UUID,
    p_winner_team TEXT
)
RETURNS JSON AS $$
DECLARE
    v_admin_id UUID;
    v_match RECORD;
    v_pred RECORD;
    v_user_balance RECORD;
    v_payout INT;
    v_new_balance INT;
    v_settled_count INT := 0;
BEGIN
    v_admin_id := auth.uid();
    IF NOT public.is_current_user_admin() THEN
        RETURN json_build_object('success', false, 'error', 'Unauthorized: Admin role required');
    END IF;

    SELECT * INTO v_match FROM public.matches WHERE id = p_match_id;
    IF NOT FOUND THEN
        RETURN json_build_object('success', false, 'error', 'Match not found');
    END IF;

    -- Update match as completed with winner
    UPDATE public.matches
    SET status = 'COMPLETED',
        winner_team = p_winner_team,
        updated_at = NOW()
    WHERE id = p_match_id;

    -- Settle predictions
    FOR v_pred IN
        SELECT * FROM public.predictions
        WHERE match_id = p_match_id AND status = 'PENDING'
    LOOP
        -- Check if predicted team matches winner
        IF v_pred.predicted_team = p_winner_team OR
           (v_pred.predicted_team = v_match.team1_short AND p_winner_team = v_match.team1) OR
           (v_pred.predicted_team = v_match.team2_short AND p_winner_team = v_match.team2) OR
           (v_pred.predicted_team = v_match.team1 AND p_winner_team = v_match.team1_short) OR
           (v_pred.predicted_team = v_match.team2 AND p_winner_team = v_match.team2_short) THEN

            -- WINNER: 2x payout (returns original points + 1x winnings)
            v_payout := v_pred.points * 2;

            SELECT * INTO v_user_balance FROM public.user_balances WHERE user_id = v_pred.user_id FOR UPDATE;
            v_new_balance := v_user_balance.balance + v_payout;

            UPDATE public.user_balances
            SET balance = v_new_balance,
                total_won = total_won + (v_payout - v_pred.points),
                updated_at = NOW()
            WHERE user_id = v_pred.user_id;

            UPDATE public.predictions
            SET status = 'WON'
            WHERE id = v_pred.id;

            INSERT INTO public.balance_transactions (
                user_id, amount, balance_before, balance_after, transaction_type, match_id, description
            ) VALUES (
                v_pred.user_id, v_payout, v_user_balance.balance, v_new_balance,
                'PREDICTION_WON', p_match_id,
                format('Prediction Won on %s! Payout of %s points', p_winner_team, v_payout)
            );
        ELSE
            -- LOSER
            UPDATE public.predictions
            SET status = 'LOST'
            WHERE id = v_pred.id;

            UPDATE public.user_balances
            SET total_lost = total_lost + v_pred.points,
                updated_at = NOW()
            WHERE user_id = v_pred.user_id;
        END IF;

        v_settled_count := v_settled_count + 1;
    END LOOP;

    INSERT INTO public.admin_audit_logs (admin_id, action, details)
    VALUES (
        v_admin_id, 'RESOLVE_MATCH',
        json_build_object('match_id', p_match_id, 'winner_team', p_winner_team, 'settled_predictions', v_settled_count)
    );

    RETURN json_build_object('success', true, 'settled_count', v_settled_count, 'message', format('Match resolved. Winner: %s. %s predictions settled.', p_winner_team, v_settled_count));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
