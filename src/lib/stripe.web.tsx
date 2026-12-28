import { Elements, PaymentElement, useElements, useStripe as useStripeJs } from '@stripe/react-stripe-js';
// The /pure entry only fetches Stripe.js when someone actually pays, rather
// than on every page view for every visitor.
import type { Stripe } from '@stripe/stripe-js';
import { loadStripe } from '@stripe/stripe-js/pure';
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/ui';
import { colors, radius, spacing } from '../theme';
import { WEB_BASE_PATH } from './webBase';

// The web build of the app. Phones use Stripe's native payment sheet (see
// stripe.tsx); a browser has no native module, so this file gives AppContext
// the same initPaymentSheet / presentPaymentSheet pair, backed by Stripe.js and
// the Payment Element in a modal instead.
//
// Card details are typed into Stripe's own iframe, served from js.stripe.com.
// They never touch RockServ's page, code or servers, which keeps the site in
// the lightest PCI scope (SAQ A), the same as the phone app.

type SheetError = { message: string; code: 'Failed' | 'Canceled' };
type SheetResult = { error?: SheetError };

type InitParams = {
  merchantDisplayName?: string;
  paymentIntentClientSecret: string;
  returnURL?: string;
  allowsDelayedPaymentMethods?: boolean;
};

type StripeApi = {
  initPaymentSheet: (params: InitParams) => Promise<SheetResult>;
  presentPaymentSheet: () => Promise<SheetResult>;
};

const NOT_SET_UP: SheetError = {
  code: 'Failed',
  message: 'Card payments are not set up on this website yet. Please pay in the RockServ app for now.',
};

const StripeContext = createContext<StripeApi | null>(null);

// loadStripe must run once per page, not once per render, or Stripe.js is
// fetched again and the Payment Element loses its state.
let stripePromise: Promise<Stripe | null> | null = null;
let stripeKey = '';
function getStripe(publishableKey: string) {
  if (!stripePromise || stripeKey !== publishableKey) {
    stripeKey = publishableKey;
    stripePromise = loadStripe(publishableKey);
  }
  return stripePromise;
}

// Only ever send the payer back to this site. A return URL is a redirect target,
// and an open redirect on a payment page is a phishing gift.
function safeReturnUrl(candidate?: string) {
  const origin = window.location.origin;
  if (candidate) {
    try {
      const url = new URL(candidate, origin);
      if (url.origin === origin) return url.toString();
    } catch {
      // Fall through to the default.
    }
  }
  return `${origin}${WEB_BASE_PATH}/stripe-redirect`;
}

type Pending = InitParams & { returnURL: string };

export function StripeProvider({
  publishableKey,
  children,
}: {
  publishableKey: string;
  urlScheme?: string;
  children: React.ReactNode;
}) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [visible, setVisible] = useState(false);
  const resolver = useRef<((result: SheetResult) => void) | null>(null);

  // Publishable keys start pk_. Anything else (above all a secret sk_ or rk_
  // key pasted into the wrong variable) is refused rather than sent to a browser.
  const keyLooksValid = publishableKey.startsWith('pk_');

  const finish = useCallback((result: SheetResult) => {
    setVisible(false);
    const resolve = resolver.current;
    resolver.current = null;
    resolve?.(result);
  }, []);

  const api = useMemo<StripeApi>(
    () => ({
      initPaymentSheet: async (params) => {
        if (!keyLooksValid) return { error: NOT_SET_UP };
        if (!params.paymentIntentClientSecret) {
          return { error: { code: 'Failed', message: 'Could not start the payment.' } };
        }
        setPending({ ...params, returnURL: safeReturnUrl(params.returnURL) });
        return {};
      },
      presentPaymentSheet: () =>
        new Promise<SheetResult>((resolve) => {
          if (!keyLooksValid) {
            resolve({ error: NOT_SET_UP });
            return;
          }
          // A second tap while the first is still open cancels the first, so
          // no promise is left hanging.
          resolver.current?.({ error: { code: 'Canceled', message: 'Cancelled' } });
          resolver.current = resolve;
          setVisible(true);
        }),
    }),
    [keyLooksValid]
  );

  return (
    <StripeContext.Provider value={api}>
      {children}
      {/* Only created when someone pays. Browsers stack these windows in the
          order they were created, so one made when the app opened would sit
          behind the chat the customer is paying from. */}
      {visible && !!pending && (
      <Modal
        visible
        transparent
        animationType="fade"
        onRequestClose={() => finish({ error: { code: 'Canceled', message: 'Cancelled' } })}
      >
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={styles.header}>
              <Text style={styles.title}>Pay {pending?.merchantDisplayName || 'RockServ'}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                onPress={() => finish({ error: { code: 'Canceled', message: 'Cancelled' } })}
                hitSlop={12}
              >
                <Text style={styles.close}>✕</Text>
              </Pressable>
            </View>
            {pending && keyLooksValid ? (
              <Elements
                // A new client secret needs a fresh Elements instance.
                key={pending.paymentIntentClientSecret}
                stripe={getStripe(publishableKey)}
                options={{
                  clientSecret: pending.paymentIntentClientSecret,
                  appearance: {
                    theme: 'stripe',
                    variables: {
                      colorPrimary: colors.accentGradientStart,
                      colorText: colors.text,
                      borderRadius: '10px',
                    },
                  },
                }}
              >
                <PaymentForm returnUrl={pending.returnURL} onDone={finish} />
              </Elements>
            ) : null}
            <Text style={styles.footnote}>Card details go straight to Stripe. RockServ never sees or stores them.</Text>
          </View>
        </View>
      </Modal>
      )}
    </StripeContext.Provider>
  );
}

function PaymentForm({ returnUrl, onDone }: { returnUrl: string; onDone: (result: SheetResult) => void }) {
  const stripe = useStripeJs();
  const elements = useElements();
  const [ready, setReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePay() {
    if (!stripe || !elements || submitting) return;
    setSubmitting(true);
    setError(null);
    const { error: confirmError, paymentIntent } = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: returnUrl },
      // Cards normally finish right here, including 3D Secure, which Stripe
      // shows in its own pop-up. Only a method that truly needs a full-page
      // redirect leaves the site, and it comes back to returnUrl.
      redirect: 'if_required',
    });
    setSubmitting(false);
    if (confirmError) {
      // Card declined, wrong CVC and so on: keep the form open so they can fix it.
      setError(confirmError.message ?? 'The payment did not go through.');
      return;
    }
    if (paymentIntent && (paymentIntent.status === 'succeeded' || paymentIntent.status === 'processing')) {
      onDone({});
      return;
    }
    setError('The payment did not go through. Please try again.');
  }

  return (
    <View>
      <View style={styles.elementWrap}>
        <PaymentElement
          onReady={() => setReady(true)}
          options={{ layout: 'tabs', wallets: { applePay: 'never', googlePay: 'never' } }}
        />
        {!ready ? <ActivityIndicator style={{ marginVertical: spacing.lg }} color={colors.primary} /> : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button title="Pay now" variant="accent" onPress={handlePay} loading={submitting} disabled={!stripe || !ready || submitting} />
    </View>
  );
}

export function useStripe(): StripeApi {
  const api = useContext(StripeContext);
  if (!api) throw new Error('useStripe must be used inside StripeProvider');
  return api;
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  sheet: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '90%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    overflow: 'scroll' as any,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  title: { fontSize: 18, fontWeight: '800', color: colors.primary, flexShrink: 1 },
  close: { fontSize: 18, color: colors.textMuted, paddingHorizontal: spacing.xs },
  elementWrap: { marginBottom: spacing.md, minHeight: 120 },
  error: { color: colors.danger, marginBottom: spacing.md, fontSize: 14 },
  footnote: { marginTop: spacing.md, fontSize: 12, color: colors.textFaint, textAlign: 'center' },
});
