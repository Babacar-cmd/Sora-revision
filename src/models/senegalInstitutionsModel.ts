export type InstitutionCategory = 'excellence' | 'public_university';

export interface SenegaleseInstitution {
  id: 'ept' | 'ems' | 'esmt' | 'pms' | 'estm' | 'ucad' | 'ugb' | 'uadb' | 'uasz';
  acronym: string;
  name: string;
  city: string;
  category: InstitutionCategory;
  categoryLabel: string;
  logoUrl: string;
  motto: string;
  dedication: string;
  accentFrom: string;
  accentTo: string;
  glowRgba: string;
}

export const SENEGAL_INSTITUTIONS: SenegaleseInstitution[] = [
  {
    id: 'ept',
    acronym: 'EPT',
    name: 'École Polytechnique de Thiès',
    city: 'Thiès',
    category: 'excellence',
    categoryLabel: 'École d’excellence',
    logoUrl: '/assets/logos/ept.png',
    motto: 'Sagesse · Devoir',
    dedication:
      'Dédicace aux polytechniciens de Thiès, fers de lance de l’ingénierie africaine qui transforment la science en infrastructures durables.',
    accentFrom: '#1D4ED8',
    accentTo: '#F59E0B',
    glowRgba: 'rgba(37, 99, 235, 0.24)',
  },
  {
    id: 'ems',
    acronym: 'EMS',
    name: 'École Militaire de Santé',
    city: 'Dakar',
    category: 'excellence',
    categoryLabel: 'École d’excellence',
    logoUrl: '/assets/logos/ems.png',
    motto: 'Honneur, discipline et vocation médicale',
    dedication:
      'Dédicace aux élèves-officiers médecins, pharmaciens et chirurgiens de l’EMS, alliant abnégation militaire et excellence au service de la vie.',
    accentFrom: '#B91C1C',
    accentTo: '#10B981',
    glowRgba: 'rgba(185, 28, 28, 0.22)',
  },
  {
    id: 'esmt',
    acronym: 'ESMT',
    name: 'École Supérieure Multinationale des Télécommunications',
    city: 'Dakar',
    category: 'excellence',
    categoryLabel: 'École d’excellence',
    logoUrl: '/assets/logos/esmt.png',
    motto: 'Connecter l’Afrique par l’innovation',
    dedication:
      'Dédicace aux pionniers du numérique et des télécommunications de l’ESMT, architectes des réseaux et de la souveraineté digitale africaine.',
    accentFrom: '#0284C7',
    accentTo: '#6366F1',
    glowRgba: 'rgba(2, 132, 199, 0.24)',
  },
  {
    id: 'pms',
    acronym: 'PMS',
    name: 'Prytanée Militaire de Saint-Louis',
    city: 'Saint-Louis',
    category: 'excellence',
    categoryLabel: 'École d’excellence',
    logoUrl: '/assets/logos/pms.png',
    motto: 'Savoir pour mieux servir',
    dedication:
      'Dédicace aux Enfants de Troupe du Prytanée Militaire de Saint-Louis, école légendaire de discipline, de fraternité et de haute distinction.',
    accentFrom: '#991B1B',
    accentTo: '#D97706',
    glowRgba: 'rgba(217, 119, 6, 0.24)',
  },
  {
    id: 'estm',
    acronym: 'ESTM',
    name: 'École Supérieure de Technologie et de Management',
    city: 'Dakar',
    category: 'excellence',
    categoryLabel: 'École d’excellence',
    logoUrl: '/assets/logos/estm.png',
    motto: 'Technologie, leadership et audace',
    dedication:
      'Dédicace aux talents de l’ESTM qui conjuguent maîtrise technologique et vision managériale pour porter les entreprises de demain.',
    accentFrom: '#0F766E',
    accentTo: '#2563EB',
    glowRgba: 'rgba(15, 118, 110, 0.24)',
  },
  {
    id: 'ucad',
    acronym: 'UCAD',
    name: 'Université Cheikh Anta Diop',
    city: 'Dakar',
    category: 'public_university',
    categoryLabel: 'Université publique',
    logoUrl: '/assets/logos/ucad.png',
    motto: 'Lux Mea Lex',
    dedication:
      'Dédicace à l’UCAD et à sa communauté universitaire, phare historique du savoir, de la recherche scientifique et de la pensée africaine.',
    accentFrom: '#0284C7',
    accentTo: '#1D4ED8',
    glowRgba: 'rgba(2, 132, 199, 0.24)',
  },
  {
    id: 'ugb',
    acronym: 'UGB',
    name: 'Université Gaston Berger',
    city: 'Saint-Louis',
    category: 'public_university',
    categoryLabel: 'Université publique',
    logoUrl: '/assets/logos/ugb.png',
    motto: 'L’excellence au service du développement',
    dedication:
      'Dédicace aux Sanarois de l’UGB de Saint-Louis, temple de rigueur académique, de créativité intellectuelle et de valeurs citoyennes.',
    accentFrom: '#C2410C',
    accentTo: '#0284C7',
    glowRgba: 'rgba(194, 65, 12, 0.22)',
  },
  {
    id: 'uadb',
    acronym: 'UADB',
    name: 'Université Alioune Diop de Bambey',
    city: 'Bambey',
    category: 'public_university',
    categoryLabel: 'Université publique',
    logoUrl: '/assets/logos/uadb.png',
    motto: 'L’Excellence est ma Constance, l’Éthique ma Vertu',
    dedication:
      'Dédicace aux étudiants et enseignants de l’UADB de Bambey, moteurs d’innovation scientifique et de progrès au cœur du Baol.',
    accentFrom: '#2563EB',
    accentTo: '#92400E',
    glowRgba: 'rgba(37, 99, 235, 0.24)',
  },
  {
    id: 'uasz',
    acronym: 'UASZ',
    name: 'Université Assane Seck de Ziguinchor',
    city: 'Ziguinchor',
    category: 'public_university',
    categoryLabel: 'Université publique',
    logoUrl: '/assets/logos/uasz.png',
    motto: 'L’excellence, ma référence',
    dedication:
      'Dédicace à l’UASZ de Ziguinchor, joyau académique de la Casamance porté par la résilience, l’ouverture et la quête perpétuelle d’excellence.',
    accentFrom: '#059669',
    accentTo: '#84CC16',
    glowRgba: 'rgba(5, 150, 105, 0.24)',
  },
];
