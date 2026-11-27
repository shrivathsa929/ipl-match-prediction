-- ============================================================================
-- IPL MATCH PREDICTION GAME - COMPLETE ALL-IN-ONE DATABASE SETUP SCRIPT
-- Execute this entire script in Supabase SQL Editor:
-- https://supabase.com/dashboard/project/oqfdemsmuycvjkehtpki/sql
-- ============================================================================

-- ============================================================================
-- STEP 1: CLEAN RESET - DROP ALL EXISTING OBJECTS
-- ============================================================================
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP FUNCTION IF EXISTS public.handle_new_user() CASCADE;
DROP FUNCTION IF EXISTS public.user_place_prediction(UUID, TEXT, INT, BOOLEAN) CASCADE;
DROP FUNCTION IF EXISTS public.user_place_prediction(UUID, TEXT, INT) CASCADE;
DROP FUNCTION IF EXISTS public.admin_claim_role(TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.is_current_user_admin() CASCADE;
DROP FUNCTION IF EXISTS public.admin_set_user_balance(UUID, INT, TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.admin_set_common_balance(INT, TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.admin_clear_all_balances(TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.admin_update_settings(INT, INT, INT, BOOLEAN) CASCADE;
DROP FUNCTION IF EXISTS public.admin_tournament_reset(INT, INT, INT, INT, BOOLEAN, TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.process_missed_predictions(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.admin_resolve_match(UUID, TEXT) CASCADE;

DROP TABLE IF EXISTS public.admin_audit_logs CASCADE;
DROP TABLE IF EXISTS public.balance_transactions CASCADE;
DROP TABLE IF EXISTS public.predictions CASCADE;
DROP TABLE IF EXISTS public.user_balances CASCADE;
DROP TABLE IF EXISTS public.matches CASCADE;
DROP TABLE IF EXISTS public.system_settings CASCADE;
DROP TABLE IF EXISTS public.profiles CASCADE;

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- STEP 2: CREATE CORE TABLES
-- ============================================================================

-- 1. Profiles Table
CREATE TABLE public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    is_admin BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. System Settings Table
CREATE TABLE public.system_settings (
    id INT PRIMARY KEY DEFAULT 1,
    current_season INT DEFAULT 2027,
    initial_virtual_balance INT DEFAULT 1000 CHECK (initial_virtual_balance >= 0),
    global_min_prediction INT DEFAULT 50 CHECK (global_min_prediction > 0),
    global_max_prediction INT DEFAULT 500 CHECK (global_max_prediction >= global_min_prediction),
    total_cards_allowed INT DEFAULT 2 CHECK (total_cards_allowed >= 0),
    predictions_globally_enabled BOOLEAN DEFAULT TRUE,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT single_row_system_settings CHECK (id = 1)
);

-- 3. User Balances Table
CREATE TABLE public.user_balances (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    balance INT DEFAULT 1000 CHECK (balance >= 0),
    total_won INT DEFAULT 0,
    total_lost INT DEFAULT 0,
    cards_used INT DEFAULT 0 CHECK (cards_used >= 0),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. IPL Matches Table
CREATE TABLE public.matches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    season INT DEFAULT 2027,
    match_number INT,
    team1 TEXT NOT NULL,
    team2 TEXT NOT NULL,
    team1_short TEXT NOT NULL,
    team2_short TEXT NOT NULL,
    match_date DATE NOT NULL,
    toss_time_utc TIMESTAMPTZ NOT NULL,
    venue TEXT NOT NULL,
    status TEXT DEFAULT 'UPCOMING' CHECK (status IN ('UPCOMING', 'IN_PROGRESS', 'LIVE', 'TOSS_COMPLETED', 'COMPLETED', 'CANCELLED')),
    winner_team TEXT,
    min_prediction INT,
    max_prediction INT,
    predictions_enabled BOOLEAN DEFAULT TRUE,
    delay_reason TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ensure delay_reason column exists on existing matches table
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS delay_reason TEXT;

-- 5. Match Predictions Table
CREATE TABLE public.predictions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
    predicted_team TEXT NOT NULL,
    points INT DEFAULT 0 CHECK (points >= 0),
    is_card BOOLEAN DEFAULT FALSE,
    status TEXT DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'WON', 'LOST', 'MISSED')),
    payout_amount INT DEFAULT 0,
    submitted_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_user_match UNIQUE (user_id, match_id)
);

-- 6. Balance Transactions Table (Ledger)
CREATE TABLE public.balance_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    amount INT NOT NULL,
    balance_before INT NOT NULL,
    balance_after INT NOT NULL,
    transaction_type TEXT NOT NULL,
    match_id UUID REFERENCES public.matches(id) ON DELETE SET NULL,
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Admin Audit Logs Table
CREATE TABLE public.admin_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    details JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- STEP 3: CONFIGURE ROW LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.balance_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- Allow read and manage of system settings and matches
CREATE POLICY "Public read system settings" ON public.system_settings FOR SELECT USING (true);
CREATE POLICY "Allow manage system settings" ON public.system_settings FOR ALL USING (true);
CREATE POLICY "Public read matches" ON public.matches FOR SELECT USING (true);
CREATE POLICY "Allow manage matches" ON public.matches FOR ALL USING (true);

-- Profiles policies
CREATE POLICY "Public read profiles" ON public.profiles FOR SELECT USING (true);
CREATE POLICY "Users update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id);

-- User balances policies
CREATE POLICY "Users read own balance" ON public.user_balances FOR SELECT USING (auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true));
CREATE POLICY "Users update own balance" ON public.user_balances FOR ALL USING (true);

-- Predictions policies
CREATE POLICY "Users manage own predictions" ON public.predictions FOR ALL USING (auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true));
CREATE POLICY "Public read predictions" ON public.predictions FOR SELECT USING (true);

-- Balance transactions policies
CREATE POLICY "Users read own transactions" ON public.balance_transactions FOR SELECT USING (auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true));
CREATE POLICY "System insert transactions" ON public.balance_transactions FOR INSERT WITH CHECK (true);

-- Admin audit logs policies
CREATE POLICY "Admin audit logs access" ON public.admin_audit_logs FOR ALL USING (true);

-- ============================================================================
-- STEP 4: AUTOMATIC USER ONBOARDING TRIGGER
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_init_balance INT := 1000;
    v_full_name TEXT;
    v_username TEXT;
    v_is_admin BOOLEAN := FALSE;
BEGIN
    -- Read configured initial balance
    SELECT COALESCE(initial_virtual_balance, 1000) INTO v_init_balance FROM public.system_settings WHERE id = 1;

    v_full_name := COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1));
    v_username := COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1));

    -- Auto-grant admin role if email matches admin pattern or primary admin
    IF NEW.email = 'shrivathsasksomanahalli@gmail.com' OR NEW.email ILIKE 'admin@%' THEN
        v_is_admin := TRUE;
    END IF;

    -- Create Profile
    INSERT INTO public.profiles (id, full_name, username, email, is_admin)
    VALUES (NEW.id, v_full_name, v_username, NEW.email, v_is_admin)
    ON CONFLICT (id) DO UPDATE SET is_admin = EXCLUDED.is_admin;

    -- Create User Balance
    INSERT INTO public.user_balances (user_id, balance, total_won, total_lost, cards_used)
    VALUES (NEW.id, v_init_balance, 0, 0, 0)
    ON CONFLICT (user_id) DO NOTHING;

    -- Record initial bonus transaction
    INSERT INTO public.balance_transactions (
        user_id, amount, balance_before, balance_after, transaction_type, description
    ) VALUES (
        NEW.id, v_init_balance, 0, v_init_balance, 'INITIAL_BONUS',
        format('Welcome bonus: Initial %s virtual points credited', v_init_balance)
    );

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- STEP 5: STORED PROCEDURES & PROCEDURAL LOGIC
-- ============================================================================

-- 1. Helper: Check if current user is admin
CREATE OR REPLACE FUNCTION public.is_current_user_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND is_admin = TRUE
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2. Claim Administrator Role with passkey
CREATE OR REPLACE FUNCTION public.admin_claim_role(p_secret TEXT)
RETURNS JSON AS $$
DECLARE
    v_user_id UUID;
    v_email TEXT;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RETURN json_build_object('success', false, 'error', 'Authentication required. Log in first.');
    END IF;

    SELECT email INTO v_email FROM public.profiles WHERE id = v_user_id;

    IF p_secret IN ('IPL_ADMIN_SECURE_2026', 'ipl_admin_master_2026')
       OR v_email = 'shrivathsasksomanahalli@gmail.com'
       OR v_email ILIKE 'admin@%' THEN
        UPDATE public.profiles
        SET is_admin = TRUE, updated_at = NOW()
        WHERE id = v_user_id;

        INSERT INTO public.admin_audit_logs (admin_id, action, target_type, target_id, details)
        VALUES (v_user_id, 'CLAIM_ADMIN_ROLE', 'profile', v_user_id::text, json_build_object('email', v_email));

        RETURN json_build_object('success', true, 'message', 'Administrator privileges granted successfully.');
    ELSE
        RETURN json_build_object('success', false, 'error', 'Invalid administrator secret code.');
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Stored Procedure: Admin Set Individual User Balance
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
    IF p_new_balance < 0 THEN
        RETURN json_build_object('success', false, 'error', 'Balance cannot be negative');
    END IF;

    SELECT balance INTO v_old_balance FROM public.user_balances WHERE user_id = p_target_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN json_build_object('success', false, 'error', 'User balance record not found');
    END IF;

    v_diff := p_new_balance - v_old_balance;

    UPDATE public.user_balances
    SET balance = p_new_balance, updated_at = NOW()
    WHERE user_id = p_target_user_id;

    INSERT INTO public.balance_transactions (
        user_id, amount, balance_before, balance_after, transaction_type, description
    ) VALUES (
        p_target_user_id, v_diff, v_old_balance, p_new_balance, 'ADMIN_SET_BALANCE', p_reason
    );

    INSERT INTO public.admin_audit_logs (
        admin_id, action, target_type, target_id, details
    ) VALUES (
        v_admin_id, 'SET_USER_BALANCE', 'user_balance', p_target_user_id::text,
        json_build_object('old_balance', v_old_balance, 'new_balance', p_new_balance, 'reason', p_reason)
    );

    RETURN json_build_object('success', true, 'message', format('User balance set to %s points', p_new_balance));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. Stored Procedure: Admin Set Common Balance For All Users
CREATE OR REPLACE FUNCTION public.admin_set_common_balance(
    p_new_balance INT,
    p_reason TEXT DEFAULT 'Common balance updated by admin'
)
RETURNS JSON AS $$
DECLARE
    v_admin_id UUID;
    v_count INT := 0;
BEGIN
    v_admin_id := auth.uid();
    IF p_new_balance < 0 THEN
        RETURN json_build_object('success', false, 'error', 'Common balance cannot be negative');
    END IF;

    INSERT INTO public.balance_transactions (user_id, amount, balance_before, balance_after, transaction_type, description)
    SELECT user_id, (p_new_balance - balance), balance, p_new_balance, 'ADMIN_SET_COMMON_BALANCE', p_reason
    FROM public.user_balances;

    UPDATE public.user_balances
    SET balance = p_new_balance, updated_at = NOW();

    GET DIAGNOSTICS v_count = ROW_COUNT;

    INSERT INTO public.admin_audit_logs (admin_id, action, details)
    VALUES (v_admin_id, 'SET_COMMON_BALANCE', json_build_object('common_balance', p_new_balance, 'affected_users', v_count, 'reason', p_reason));

    RETURN json_build_object('success', true, 'message', format('Common balance of %s points applied to %s users', p_new_balance, v_count), 'affected_users', v_count);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. Stored Procedure: Admin Tournament Reset
CREATE OR REPLACE FUNCTION public.admin_tournament_reset(
    p_initial_balance INT DEFAULT 1000,
    p_min_prediction INT DEFAULT 50,
    p_max_prediction INT DEFAULT 500,
    p_total_cards INT DEFAULT 2,
    p_apply_initial_to_all BOOLEAN DEFAULT TRUE,
    p_reason TEXT DEFAULT 'Admin complete tournament reset'
)
RETURNS JSON AS $$
DECLARE
    v_admin_id UUID;
    v_user_count INT := 0;
BEGIN
    v_admin_id := auth.uid();

    -- Step 1: Update system settings
    UPDATE public.system_settings
    SET
        initial_virtual_balance = p_initial_balance,
        global_min_prediction = p_min_prediction,
        global_max_prediction = p_max_prediction,
        total_cards_allowed = p_total_cards,
        updated_at = NOW()
    WHERE id = 1;

    -- Step 2: Zero all balances first!
    UPDATE public.user_balances
    SET balance = 0, total_won = 0, total_lost = 0, cards_used = 0, updated_at = NOW();

    GET DIAGNOSTICS v_user_count = ROW_COUNT;

    -- Step 3: If apply_initial_to_all is true, grant new initial balance to all users
    IF p_apply_initial_to_all AND p_initial_balance > 0 THEN
        UPDATE public.user_balances
        SET balance = p_initial_balance, updated_at = NOW();

        INSERT INTO public.balance_transactions (
            user_id, amount, balance_before, balance_after, transaction_type, description
        )
        SELECT
            user_id, p_initial_balance, 0, p_initial_balance, 'TOURNAMENT_RESET_GRANT',
            format('Tournament reset: initial %s pts granted', p_initial_balance)
        FROM public.user_balances;
    END IF;

    -- Record Audit Log
    INSERT INTO public.admin_audit_logs (
        admin_id, action, details
    ) VALUES (
        v_admin_id, 'TOURNAMENT_RESET',
        json_build_object(
            'initial_balance', p_initial_balance,
            'min_prediction', p_min_prediction,
            'max_prediction', p_max_prediction,
            'total_cards', p_total_cards,
            'apply_initial_to_all', p_apply_initial_to_all,
            'affected_users', v_user_count,
            'reason', p_reason
        )
    );

    RETURN json_build_object(
        'success', true,
        'message', format('Tournament reset completed. %s users zeroed and re-initialized with %s pts and %s cards.', v_user_count, p_initial_balance, p_total_cards),
        'affected_users', v_user_count
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 6. Process Missed Predictions After Scheduled Toss
CREATE OR REPLACE FUNCTION public.process_missed_predictions(p_match_id UUID)
RETURNS INT AS $$
DECLARE
    v_match RECORD;
    v_min_deduction INT;
    v_user RECORD;
    v_affected INT := 0;
    v_deduct_amount INT;
    v_new_bal INT;
BEGIN
    SELECT * INTO v_match FROM public.matches WHERE id = p_match_id;
    IF NOT FOUND THEN RETURN 0; END IF;

    SELECT COALESCE(v_match.min_prediction, s.global_min_prediction, 50)
    INTO v_min_deduction
    FROM public.system_settings s WHERE s.id = 1;

    -- Find users who did NOT submit prediction for this match
    FOR v_user IN
        SELECT ub.user_id, ub.balance
        FROM public.user_balances ub
        WHERE ub.user_id NOT IN (
            SELECT p.user_id FROM public.predictions p WHERE p.match_id = p_match_id
        )
    LOOP
        v_deduct_amount := LEAST(v_user.balance, v_min_deduction);

        IF v_deduct_amount > 0 THEN
            v_new_bal := v_user.balance - v_deduct_amount;

            UPDATE public.user_balances
            SET balance = v_new_bal, total_lost = total_lost + v_deduct_amount, updated_at = NOW()
            WHERE user_id = v_user.user_id;

            INSERT INTO public.balance_transactions (
                user_id, amount, balance_before, balance_after, transaction_type, match_id, description
            ) VALUES (
                v_user.user_id, -v_deduct_amount, v_user.balance, v_new_bal, 'MISSED_TOSS_DEDUCTION', p_match_id,
                format('Bet is not placed - penalty for Match #%s (%s vs %s): -%s pts', v_match.match_number, v_match.team1_short, v_match.team2_short, v_deduct_amount)
            );

            INSERT INTO public.predictions (
                user_id, match_id, predicted_team, points, status
            ) VALUES (
                v_user.user_id, p_match_id, 'NONE', v_deduct_amount, 'MISSED'
            );

            v_affected := v_affected + 1;
        END IF;
    END LOOP;

    -- Update match status so it is no longer marked UPCOMING after toss
    UPDATE public.matches
    SET status = 'TOSS_COMPLETED', updated_at = NOW()
    WHERE id = p_match_id AND status = 'UPCOMING';

    RETURN v_affected;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 7. Auto-Advance Season Trigger
-- Automatically checks when matches in the active season conclude.
-- When all matches are COMPLETED or CANCELLED, advances system_settings.current_season to next year (2027 -> 2028 -> 2029...)
CREATE OR REPLACE FUNCTION public.check_season_completion()
RETURNS TRIGGER AS $$
DECLARE
    v_season INT;
    v_remaining INT;
BEGIN
    v_season := COALESCE(NEW.season, 2027);

    IF NEW.status IN ('COMPLETED', 'CANCELLED') THEN
        SELECT COUNT(*) INTO v_remaining
        FROM public.matches
        WHERE season = v_season AND status IN ('UPCOMING', 'IN_PROGRESS', 'LIVE', 'TOSS_COMPLETED');

        IF v_remaining = 0 THEN
            UPDATE public.system_settings
            SET current_season = v_season + 1, updated_at = NOW()
            WHERE id = 1;

            -- Purge matches older than the previous season (maintain only immediate previous year)
            -- Since it's a new website, do not consider 2026 matches
            DELETE FROM public.matches
            WHERE season < GREATEST(2027, v_season)
               OR match_date < format('%s-01-01', GREATEST(2027, v_season))::date;

            INSERT INTO public.admin_audit_logs (action, details)
            VALUES (
                'SEASON_CONCLUDED_AUTO_ADVANCED',
                json_build_object(
                    'concluded_season', v_season,
                    'new_season', v_season + 1,
                    'message', format('All matches in IPL %s completed. Auto-advanced to IPL %s. Older history purged.', v_season, v_season + 1)
                )
            );
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_check_season_completion ON public.matches;
CREATE TRIGGER trg_check_season_completion
AFTER UPDATE OF status ON public.matches
FOR EACH ROW EXECUTE FUNCTION public.check_season_completion();

-- ============================================================================
-- STEP 6: INITIAL SEED DATA
-- ============================================================================

-- 1. Seed System Settings with active current_season = 2027
INSERT INTO public.system_settings (id, current_season, initial_virtual_balance, global_min_prediction, global_max_prediction, total_cards_allowed, predictions_globally_enabled)
VALUES (1, 2027, 1000, 50, 500, 2, TRUE)
ON CONFLICT (id) DO UPDATE SET
    current_season = COALESCE(EXCLUDED.current_season, 2027),
    initial_virtual_balance = EXCLUDED.initial_virtual_balance,
    global_min_prediction = EXCLUDED.global_min_prediction,
    global_max_prediction = EXCLUDED.global_max_prediction,
    total_cards_allowed = EXCLUDED.total_cards_allowed;

-- 2. Clean up any corrupted legacy admin user from auth tables if present
DO $$
BEGIN
    DELETE FROM auth.identities WHERE user_id IN (SELECT id FROM auth.users WHERE email = 'admin@iplpredict.com');
    DELETE FROM auth.users WHERE email = 'admin@iplpredict.com';
    DELETE FROM public.profiles WHERE email = 'admin@iplpredict.com';
END $$;

-- 3. Backfill profiles and balances for existing auth users & ensure shrivathsasksomanahalli@gmail.com is Administrator
INSERT INTO public.profiles (id, full_name, username, email, is_admin)
SELECT
    id,
    COALESCE(raw_user_meta_data->>'full_name', split_part(email, '@', 1)),
    COALESCE(raw_user_meta_data->>'username', split_part(email, '@', 1)),
    email,
    CASE WHEN email = 'shrivathsasksomanahalli@gmail.com' OR email ILIKE 'admin@%' THEN TRUE ELSE FALSE END
FROM auth.users
ON CONFLICT (id) DO UPDATE SET
    is_admin = EXCLUDED.is_admin;

INSERT INTO public.user_balances (user_id, balance, total_won, total_lost, cards_used)
SELECT id, 1000, 0, 0, 0
FROM auth.users
ON CONFLICT (user_id) DO NOTHING;

-- 4. IPL 2027 Fixture Policy:
-- Official BCCI IPL 2027 fixtures have not been announced yet.
-- To ensure 100% data authenticity without dummy data, the matches table starts clean and empty.
-- Real fixtures will be populated as soon as BCCI officially releases the tournament schedule.
DELETE FROM public.matches;
