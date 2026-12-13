import {
  Activity,
  Radar,
  BarChart3, Building2, Filter, Briefcase, CalendarDays, CircleDollarSign, Clapperboard, FolderKanban, Globe, History, Images,
  LayoutGrid, LayoutDashboard, Lightbulb, ListChecks, Receipt, Tags, Users, type LucideIcon,
} from 'lucide-react';
import type { WorkspaceId } from './lib/types';
import madeireiraLogo from './assets/madeireira-logo.webp';
import jazzbitMark from './assets/jazzbit-mark.webp';
import jazzbitLogo from './assets/jazzbit-logo.webp';

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  mobile?: boolean;
  /** Starts a labelled group in the sidebar. */
  group?: string;
}
export interface WorkspaceDef {
  id: WorkspaceId;
  name: string;
  subtitle: string;
  icon: LucideIcon;
  /** square brand mark (switcher, menus) */
  logo: string;
  /** wide brand lockup when the workspace has one */
  wordmark?: string;
  nav: NavItem[];
}

export const WORKSPACES: Record<WorkspaceId, WorkspaceDef> = {
  madeireira: {
    id: 'madeireira',
    name: 'Madeireira Ideal',
    subtitle: 'Gestão de marketing',
    icon: Building2,
    logo: madeireiraLogo,
    nav: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, mobile: true },
      { id: 'publicacoes', label: 'Publicações', icon: ListChecks, mobile: true },
      { id: 'instagram', label: 'Instagram Preview', icon: LayoutGrid, mobile: true },
      { id: 'stories', label: 'Stories', icon: Clapperboard },
      { id: 'calendario', label: 'Calendário', icon: CalendarDays, mobile: true },
      { id: 'midia', label: 'Biblioteca de Mídia', icon: Images },
      { id: 'planejamento', label: 'Planejamento', icon: Lightbulb },
      { id: 'relatorios', label: 'Relatórios', icon: BarChart3 },
    ],
  },
  personal: {
    id: 'personal',
    name: 'Pessoal',
    subtitle: 'Jazzbit · Negócio de sites',
    icon: Briefcase,
    logo: jazzbitMark,
    wordmark: jazzbitLogo,
    nav: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, mobile: true, group: 'Vendas' },
      { id: 'funil', label: 'Funil', icon: Filter, mobile: true },
      { id: 'radar', label: 'Radar', icon: Radar, mobile: true },
      { id: 'vendas', label: 'Vendas', icon: Receipt, mobile: true },
      { id: 'hoje', label: 'Vendas hoje', icon: Activity },
      { id: 'clientes', label: 'Clientes', icon: Users, group: 'Clientes e sites' },
      { id: 'sites', label: 'Meus Sites', icon: Globe },
      { id: 'precos', label: 'Tabela de Preços', icon: Tags },
      { id: 'projetos', label: 'Projetos', icon: FolderKanban },
      { id: 'financeiro', label: 'Financeiro', icon: CircleDollarSign, group: 'Gestão' },
      { id: 'historico', label: 'Histórico', icon: History },
    ],
  },
};
