import { createContext, useContext, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'fr';

const COPY = {
  en: {
    brandSub: 'by Jalla · Managed Procurement',
    navBuyer: 'Stage Materials & Quotes',
    navSupplier: 'Approved Supplier Portal',
    navVerifier: 'On-Site Verification',
    navAdmin: 'Procurement Ops & KYB',
    showroom: 'Stage Showroom',
    requests: 'My Requests & Quotes',
    supplierRfqs: 'RFQs & Dispatch',
    supplierCatalog: 'Inventory Directory',
    supplierPayouts: '50/50 Bank Payouts',
    supplierKyb: 'KYB & Terms',
    verifierQueue: '24h Delivery Verify',
    adminProcurement: 'Procurement Desk',
    adminQueue: 'Suppliers & KYB',
    signIn: 'Sign In',
    sellOnGroundwork: 'Become a Supplier',
    signOut: 'Sign Out',
    escrowBadge: '50/50 Split · 24h 3-Way Verify',
    networkFoot: 'Groundwork sources verified net supplier bids, locks below-market pricing for 48h, and protects delivery with 24h 3-way verification.',
    eyebrowShowroom: 'Groundwork Managed Procurement · Cameroon',
    headingShowroom: 'Order Stage Construction Materials',
    subShowroom: 'Build your stage material list or attach your BOQ. Groundwork collects competing net bids from approved suppliers and sends you one verified, below-market quote.',
    searchPlaceholder: 'Search cement 42.5R, HA12 rebar, Sanaga sand, gravel, tiles…',
    allMaterials: 'All Categories',
    catCement: 'Cement & Blocks',
    catSteel: 'Steel & Rebar',
    catAggregates: 'Sand & Gravel',
    catRoofing: 'Roofing',
    catFinishing: 'Tiles & Paint',
    catPlumbing: 'Plumbing & Electrical',
    catGeneral: 'General Hardware',
  },
  fr: {
    brandSub: 'par Jalla · Approvisionnement Géré',
    navBuyer: 'Matériaux & Devis',
    navSupplier: 'Portail Fournisseur Agréé',
    navVerifier: 'Vérification Chantier',
    navAdmin: 'Opérations & KYB',
    showroom: 'Catalogue Étapes',
    requests: 'Mes Demandes & Devis',
    supplierRfqs: 'Appels d’offres & Livraisons',
    supplierCatalog: 'Répertoire Stock',
    supplierPayouts: 'Paiements 50/50 Banque',
    supplierKyb: 'KYB & Conditions',
    verifierQueue: 'Vérif. Livraison 24h',
    adminProcurement: 'Bureau Achats',
    adminQueue: 'Fournisseurs & KYB',
    signIn: 'Connexion',
    sellOnGroundwork: 'Devenir Fournisseur',
    signOut: 'Déconnexion',
    escrowBadge: '50/50 · Vérification 3 Voies 24h',
    networkFoot: 'Groundwork compare les offres nettes fournisseurs, verrouille un devis sous le prix du marché pendant 48h et sécurise la livraison sous 24h.',
    eyebrowShowroom: 'Approvisionnement Géré Groundwork · Cameroun',
    headingShowroom: 'Commander vos Matériaux de Chantier',
    subShowroom: 'Composez votre liste d’étape ou joignez votre devis quantitatif (BOQ). Groundwork négocie les meilleurs prix nets et vous envoie un devis vérifié sous le prix du marché.',
    searchPlaceholder: 'Rechercher ciment 42.5R, fer HA12, sable Sanaga, gravier, carreaux…',
    allMaterials: 'Toutes catégories',
    catCement: 'Ciment & Parpaings',
    catSteel: 'Fer & Acier',
    catAggregates: 'Sable & Gravier',
    catRoofing: 'Toiture',
    catFinishing: 'Carrelage & Peinture',
    catPlumbing: 'Plomberie & Élec.',
    catGeneral: 'Quincaillerie',
  },
} as const;

export type CopyKey = keyof (typeof COPY)['en'];

export function kybStatusLabel(status: string | null | undefined, isFr: boolean): string {
  switch (status) {
    case 'approved':
      return isFr ? 'Approuvé' : 'Approved';
    case 'pending_review':
      return isFr ? 'En vérification' : 'Pending Review';
    case 'rejected':
      return isFr ? 'Modifications requises' : 'Changes Needed';
    case 'suspended':
      return isFr ? 'Suspendu' : 'Suspended';
    default:
      return isFr ? 'Brouillon' : 'Draft';
  }
}

export function categoryLabel(category: string, isFr: boolean): string {
  const map: Record<string, { en: string; fr: string }> = {
    cement: { en: 'Cement & Blocks', fr: 'Ciment & Parpaings' },
    steel: { en: 'Steel & Rebar', fr: 'Fer & Acier' },
    aggregates: { en: 'Sand & Gravel', fr: 'Sable & Gravier' },
    roofing: { en: 'Roofing', fr: 'Toiture' },
    finishing: { en: 'Tiles & Paint', fr: 'Carrelage & Peinture' },
    plumbing_electrical: { en: 'Plumbing & Electrical', fr: 'Plomberie & Élec.' },
    general: { en: 'General Hardware', fr: 'Quincaillerie' },
  };
  const hit = map[category];
  return hit ? (isFr ? hit.fr : hit.en) : category.replace(/_/g, ' & ');
}

export function staffRoleLabel(role: string, isFr: boolean): string {
  const map: Record<string, { en: string; fr: string }> = {
    owner: { en: 'Owner', fr: 'Propriétaire' },
    finance: { en: 'Finance', fr: 'Finance' },
    sales: { en: 'Sales', fr: 'Ventes' },
    dispatch: { en: 'Dispatch', fr: 'Expédition' },
  };
  const hit = map[role];
  return hit ? (isFr ? hit.fr : hit.en) : role;
}

export function payoutStatusLabel(status: string, isFr: boolean): string {
  const map: Record<string, { en: string; fr: string }> = {
    paid: { en: 'Paid', fr: 'Payé' },
    eligible: { en: 'Eligible', fr: 'Éligible' },
    pending: { en: 'Pending', fr: 'En attente' },
    processing: { en: 'Processing', fr: 'En cours' },
    held: { en: 'On Hold', fr: 'Suspendu' },
  };
  const hit = map[status];
  return hit ? (isFr ? hit.fr : hit.en) : status;
}

interface I18nCtx {
  lang: Lang;
  isFr: boolean;
  setLang: (lang: Lang) => void;
  t: (key: CopyKey) => string;
}

const I18nContext = createContext<I18nCtx | undefined>(undefined);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      const saved = localStorage.getItem('gw_supplies_lang');
      if (saved === 'fr' || saved === 'en') return saved;
      const nav = typeof navigator !== 'undefined' ? navigator.language?.toLowerCase() : '';
      return nav.startsWith('fr') ? 'fr' : 'en';
    } catch {
      return 'en';
    }
  });

  function setLang(next: Lang) {
    setLangState(next);
    try {
      localStorage.setItem('gw_supplies_lang', next);
    } catch {
      // ignore
    }
  }

  return (
    <I18nContext.Provider value={{ lang, isFr: lang === 'fr', setLang, t: key => COPY[lang][key] }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
