import type { IdeaFormat, IdeaPriority, IdeaStatus, MediaCategory, PaymentMethod, ProjectStatus, PublicationStatus, SaleStatus } from './types';

export const PUBLICATION_STATUS_LABEL: Record<PublicationStatus, string> = {
  planejado: 'Planejado',
  publicado: 'Publicado',
  arquivado: 'Arquivado',
};
export const MEDIA_CATEGORY_LABEL: Record<MediaCategory, string> = {
  posts: 'Posts',
  stories: 'Stories',
  banners: 'Banners',
  campanhas: 'Campanhas',
  produtos: 'Produtos',
  referencias: 'Referências',
  outros: 'Outros',
};
export const IDEA_STATUS_LABEL: Record<IdeaStatus, string> = {
  ideia: 'Ideia',
  producao: 'Em produção',
  aprovacao: 'Aguardando aprovação',
  pronto: 'Pronto para publicar',
  publicado: 'Publicado',
};
export const IDEA_PRIORITY_LABEL: Record<IdeaPriority, string> = { baixa: 'Baixa', media: 'Média', alta: 'Alta' };
export const IDEA_FORMAT_LABEL: Record<IdeaFormat, string> = {
  post: 'Post',
  carrossel: 'Carrossel',
  story: 'Story',
  reels: 'Reels',
  banner: 'Banner',
  campanha: 'Campanha',
};
export const SALE_STATUS_LABEL: Record<SaleStatus, string> = {
  negociacao: 'Negociação',
  fechada: 'Fechada',
  aguardando: 'Aguardando pagamento',
  pago: 'Pago',
  cancelada: 'Cancelada',
};
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  pix: 'PIX',
  dinheiro: 'Dinheiro',
  transferencia: 'Transferência',
  cartao: 'Cartão',
  outro: 'Outro',
};
export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  novo: 'Novo projeto',
  aguardando_info: 'Aguardando informações',
  desenvolvimento: 'Em desenvolvimento',
  revisao: 'Em revisão',
  aprovacao: 'Aguardando aprovação',
  concluido: 'Concluído',
  entregue: 'Entregue',
};

export type Tone = 'neutral' | 'accent' | 'good' | 'warn' | 'bad' | 'muted';
export const SALE_TONE: Record<SaleStatus, Tone> = {
  negociacao: 'neutral',
  fechada: 'accent',
  aguardando: 'warn',
  pago: 'good',
  cancelada: 'muted',
};
export const PUB_TONE: Record<PublicationStatus, Tone> = { planejado: 'accent', publicado: 'good', arquivado: 'muted' };
export const PROJECT_TONE: Record<ProjectStatus, Tone> = {
  novo: 'neutral',
  aguardando_info: 'warn',
  desenvolvimento: 'accent',
  revisao: 'accent',
  aprovacao: 'warn',
  concluido: 'good',
  entregue: 'good',
};
