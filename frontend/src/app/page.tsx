import Navbar from "@/components/landing/Navbar";
import Hero from "@/components/landing/Hero";
import DataSources from "@/components/landing/DataSources";
import Features from "@/components/landing/Features";
import HowItWorks from "@/components/landing/HowItWorks";
import Comparison from "@/components/landing/Comparison";
import Pricing from "@/components/landing/Pricing";
import Footer from "@/components/landing/Footer";
import ScrollReveal from "@/components/landing/ScrollReveal";

export default function Home() {
  return (
    <>
      <ScrollReveal />
      <Navbar />
      <Hero />
      <DataSources />
      <Features />
      <HowItWorks />
      <Comparison />
      <Pricing />
      <Footer />
    </>
  );
}
