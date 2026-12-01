"use client";

import Link from "@/components/ui/navigation-link";
import Image from '@/components/ui/backend-image';
import logo from "@/public/logo.png";
import { usePathname } from "next/navigation";
import {
  Facebook,
  Twitter,
  Instagram,
  Linkedin,
  Mail,
  Phone,
  MapPin,
} from "lucide-react";
import { getSafeExternalUrl } from "@/lib/utils";
import { readSection } from "@/lib/page-content";

const footerLinks = {
  company: [
    { label: "About Us", href: "/about" },
    { label: "Careers", href: "/careers" },
    { label: "Contact", href: "/contact" },
  ],
  forReaders: [
    { label: "Browse Books", href: "/books" },
    { label: "Bestsellers", href: "/books?tag=bestseller" },
    { label: "New Releases", href: "/books?tag=newRelease" },
  ],
  forAuthors: [
    { label: "Publish with Us", href: "/publish" },
    { label: "Publishing Packages", href: "/publish#packages" },
    { label: "Author Guidelines", href: "/author-guidelines" },
    { label: "Royalty Info", href: "/royalty-info" },
  ],
  support: [
    { label: "FAQ", href: "/faq" },
    { label: "Track Order", href: "/track-order" },
    { label: "My Orders", href: "/dashboard/orders" },
    { label: "Returns Policy", href: "/returns" },
    { label: "Terms of Service", href: "/terms" },
    { label: "Privacy Policy", href: "/privacy" },
  ],
};

import { useSiteContent } from "@/context/site-content-context";

export function Footer() {
  const pathname = usePathname();
  const { content } = useSiteContent();
  const companyLinks = [...footerLinks.company];
  if (readSection(content, "aboutTeamJson").length) companyLinks.splice(1, 0, { label: "Our Team", href: "/about#team" });

  const dynamicSocial = [
    { icon: Facebook, href: content.socialFacebook, label: "Facebook" },
    { icon: Twitter, href: content.socialTwitter, label: "Twitter" },
    { icon: Instagram, href: content.socialInstagram, label: "Instagram" },
    { icon: Linkedin, href: content.socialLinkedin, label: "LinkedIn" },
  ].filter((social) => getSafeExternalUrl(social.href));
  
  const privatePage = pathname?.startsWith('/admin') || pathname === '/author' || pathname?.startsWith('/author/') || pathname?.startsWith('/dashboard') || pathname?.startsWith('/checkout') || ['/login', '/register', '/forgot-password'].includes(pathname ?? '') || pathname?.startsWith('/reset-password');
  if (privatePage) return null;

  return (
    <footer className="min-w-0 bg-[#0F3D3E] text-white [overflow-wrap:anywhere]">
      {/* Main Footer */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-8">
          {/* Brand */}
          <div className="col-span-2 md:col-span-3 lg:col-span-2">
            <Link href="/" className="flex min-w-0 flex-wrap items-center gap-2 mb-4">
              <Image
                src={logo}
                alt="Harglim Publishers"
                className="h-10 w-auto object-contain"
              />
              <span className="font-serif text-xl font-bold">
                Harglim Publishers
              </span>
            </Link>
            <p className="text-white/70 mb-4 max-w-sm">
              {content.aboutSubtitle || content.homeSubtitle}
            </p>
            <div className="space-y-2 text-sm text-white/70">
              <div className="flex items-start gap-2">
                <MapPin className="h-4 w-4 mt-0.5 flex-shrink-0" />
                <span>
                  {[content.contactAddressLine1, content.contactAddressLine2].filter(Boolean).join(", ")}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Phone className="h-4 w-4 mt-0.5 flex-shrink-0" />
                <span>{content.contactPhone}</span>
              </div>
              <div className="flex items-start gap-2">
                <Mail className="h-4 w-4 mt-0.5 flex-shrink-0" />
                <span>{content.contactEmail}</span>
              </div>
            </div>
          </div>

          {/* Links */}
          <div>
            <h2 className="font-semibold mb-4">Company</h2>
            <ul className="space-y-2">
              {companyLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-white/70 hover:text-white transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="font-semibold mb-4">For Readers</h2>
            <ul className="space-y-2">
              {footerLinks.forReaders.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-white/70 hover:text-white transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="font-semibold mb-4">For Authors</h2>
            <ul className="space-y-2">
              {footerLinks.forAuthors.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-white/70 hover:text-white transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="font-semibold mb-4">Support</h2>
            <ul className="space-y-2">
              {footerLinks.support.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-white/70 hover:text-white transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Bottom Bar */}
      <div className="border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex flex-col md:flex-row items-center gap-2 md:gap-4 text-sm text-white/70">
              <p>
                &copy; {new Date().getFullYear()} Harglim Publishers. All rights reserved.
              </p>
              <div className="hidden md:block w-1 h-1 rounded-full bg-white/30" />
              <div className="flex items-center gap-4">
                <Link href="/terms" className="hover:text-white transition-colors">
                  Terms
                </Link>
                <Link href="/privacy" className="hover:text-white transition-colors">
                  Privacy
                </Link>
              </div>
            </div>
            <div className="flex items-center gap-4">
              {dynamicSocial.map((social) => (
                getSafeExternalUrl(social.href) ? (
                  <a
                    key={social.label}
                    href={getSafeExternalUrl(social.href)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-white/70 hover:text-white transition-colors"
                    aria-label={social.label}
                  >
                    <social.icon className="h-5 w-5" />
                  </a>
                ) : null
              ))}
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
