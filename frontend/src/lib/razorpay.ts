export interface RazorpayPaymentResponse {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
}

interface RazorpayOptions {
    key: string;
    amount: number;
    currency: string;
    name: string;
    description: string;
    order_id: string;
    handler: (response: RazorpayPaymentResponse) => void;
    prefill?: { name?: string; email?: string };
    theme?: { color?: string };
    modal?: { ondismiss?: () => void };
}

declare global {
    interface Window {
        Razorpay: new (options: RazorpayOptions) => { open(): void };
    }
}

function loadRazorpayScript(): Promise<boolean> {
    return new Promise((resolve) => {
        if (typeof window.Razorpay !== "undefined") {
            resolve(true);
            return;
        }
        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
        document.body.appendChild(script);
    });
}

export async function openRazorpayCheckout(options: {
    orderId: string;
    amount: number;
    user: { name?: string | null; email?: string | null };
    onSuccess: (response: RazorpayPaymentResponse) => void;
    onDismiss?: () => void;
}): Promise<void> {
    const loaded = await loadRazorpayScript();
    if (!loaded) throw new Error("Failed to load Razorpay SDK. Check your internet connection.");

    const key = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
    if (!key) throw new Error("Razorpay key is not configured.");

    const rzp = new window.Razorpay({
        key,
        amount: options.amount,
        currency: "INR",
        name: "FieldMind",
        description: "Pro Plan — ₹499/month",
        order_id: options.orderId,
        handler: options.onSuccess,
        prefill: {
            name: options.user.name ?? undefined,
            email: options.user.email ?? undefined,
        },
        theme: { color: "#10b981" },
        modal: { ondismiss: options.onDismiss },
    });

    rzp.open();
}
