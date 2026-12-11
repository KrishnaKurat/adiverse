import { notFound } from "next/navigation";
import { Wordmark } from "@/components/ui";

// Starting drafts. Have an Indian lawyer review these before launch (IT Act 2000, IT Rules 2021, DPDP Act 2023,
// Consumer Protection Act 2019 and the CCPA endorsement guidelines, ASCI code).
const DOCS: Record<string, { title: string; body: [string, string][] }> = {
  terms: { title: "Terms of use", body: [
    ["Who can use Adiverse", "You must be at least 13 to use Adiverse, and 18 to advertise, earn as a creator, or withdraw money. One person, one account."],
    ["Advertising", "Businesses pay to show ads inside the area they choose. Every paid post is labelled Sponsored. Advertisers are responsible for their offers being true and honoured. Adiverse reviews campaigns and can reject or stop any ad. Reach, views and results are estimates and are never guaranteed."],
    ["Creators", "Creators are paid only for verified results as defined in each campaign. Creators must disclose paid partnerships; Adiverse adds the Sponsored label automatically. Earnings are held for a review period, and earnings from fake or manipulated activity are cancelled."],
    ["Cashback and deals", "Deals are offered by businesses, not Adiverse. Cashback is credited only after the business confirms your visit with your code. One claim per person per campaign."],
    ["Wallet", "Wallet top-ups are used for advertising on Adiverse. Unused campaign budget returns to your wallet. Withdrawals go to a UPI ID or bank account in your name and may have tax deducted at source where the law requires."],
    ["Prohibited", "Fake accounts, bots, buying or selling engagement, misleading ads, illegal products, and anything that harms children are not allowed and lead to suspension and loss of earnings."],
  ] },
  privacy: { title: "Privacy policy", body: [
    ["What we collect", "Your account details, the city or GPS location you give us, your interests, what you watch and tap on Adiverse, and payment and payout details needed to move money."],
    ["How we use it", "To show you posts and ads from the Verses you choose, to measure ads honestly, to stop fraud, and to pay creators and customers. Follower counts are never used to decide who sees ads."],
    ["What advertisers see", "Only totals: how many people saw, tapped or redeemed. Never your name, contact details or exact location. When you redeem a deal, the business sees your first name."],
    ["Your choices", "You can turn off interest-based ads, download all your data, and delete your account from Profile. Some payment records are kept as tax law requires, without your personal details."],
    ["Security", "Passwords are hashed, bank account numbers are stored masked, and access to admin tools is logged."],
    ["Contact", "privacy@adiverse.app. We respond to data requests within 30 days."],
  ] },
  "ad-policy": { title: "Ad policy", body: [
    ["Be honest", "Offers must be real and available to everyone who sees the ad within its area and dates. No fake prices, fake scarcity or fake testimonials."],
    ["Label it", "Adiverse labels every paid post. Don't try to disguise ads as ordinary posts or independent reviews."],
    ["Not allowed", "Gambling, tobacco, alcohol, weapons, adult content, unapproved medicines and health claims, crypto schemes, multi-level marketing, and anything illegal in India."],
    ["Review", "Every campaign is reviewed before it runs. Rejected campaigns are refunded in full."],
  ] },
};

export default async function Legal({ params }: { params: Promise<{ doc: string }> }) {
  const d = DOCS[(await params).doc];
  if (!d) notFound();
  return (
    <main className="page narrow" style={{ paddingBottom: 60 }}>
      <Wordmark />
      <h1 style={{ margin: "28px 0 8px" }}>{d.title}</h1>
      <p className="notice warn small" style={{ marginBottom: 24 }}>Draft for review. Last updated {new Date().toLocaleDateString("en-IN", { month: "long", year: "numeric" })}.</p>
      <div className="stack-lg">{d.body.map(([h, t]) => <section key={h}><h3 style={{ marginBottom: 6 }}>{h}</h3><p className="muted">{t}</p></section>)}</div>
    </main>
  );
}
