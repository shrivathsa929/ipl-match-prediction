-- ============================================================================
-- IPL MATCH PREDICTION GAME - POWER CARDS & TOURNAMENT RESET MIGRATION
-- Run this script in your Supabase SQL Editor if needed:
-- https://supabase.com/dashboard/project/oqfdemsmuycvjkehtpki/sql
-- ============================================================================

-- 1. Add total_cards_allowed to system_settings if not present
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = 'system_settings'
        AND column_name = 'total_cards_allowed'
    ) THEN
        ALTER TABLE public.system_settings ADD COLUMN total_cards_allowed INT DEFAULT 2;
    END IF;
END $$;

-- 2. Add is_card flag to predictions if not present
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = 'predictions'
        AND column_name = 'is_card'
    ) THEN
        ALTER TABLE public.predictions ADD COLUMN is_card BOOLEAN DEFAULT FALSE;
    END IF;
END $$;

-- 3. Add cards_used to user_balances if not present
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = 'user_balances'
        AND column_name = 'cards_used'
    ) THEN
        ALTER TABLE public.user_balances ADD COLUMN cards_used INT DEFAULT 0;
    END IF;
END $$;

-- Update system_settings default total_cards_allowed to 2 if null
UPDATE public.system_settings SET total_cards_allowed = 2 WHERE total_cards_allowed IS NULL;

-- 4. Stored Procedure: Admin Tournament Reset
CREATE OR REPLACE FUNCTION public.admin_tournament_reset(
    p_initial_balance INT DEFAULT 1000,
    p_min_prediction INT DEFAULT 50,
    p_max_prediction INT DEFAULT 500,
    p_total_cards INT DEFAULT 2,
    p_apply_initial_to_all BOOLEAN DEFAULT TRUE,
    p_reason TEXT DEFAULT 'Admin tournament reset'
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

    -- Step 2: Zero all balances first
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
    ELSE
        INSERT INTO public.balance_transactions (
            user_id, amount, balance_before, balance_after, transaction_type, description
        )
        SELECT
            user_id, 0, 0, 0, 'TOURNAMENT_RESET_ZERO',
            'Tournament reset: balance set to 0'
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
        'message', format('Tournament reset completed. %s users updated with initial balance of %s pts and %s cards.', v_user_count, p_initial_balance, p_total_cards),
        'affected_users', v_user_count
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
