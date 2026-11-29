export type PublicNotice = {
  id: string;
  kind: "aviso" | "lembrete";
  category: "Ambiental" | "SST" | "Operacional";
  title: string;
  summary: string;
  nextStep: string;
  publishedOn: string;
  source: { label: string; url: string };
};

// Somente informações verificadas em fontes oficiais e próprias para a internet.
export const publicNotices: PublicNotice[] = [
  {
    id: "pa-coema-impacto-local-2026-11",
    kind: "aviso",
    category: "Ambiental",
    title: "Coema aprova mudanças no licenciamento de impacto local",
    summary: "O Conselho aprovou novas definições para as atividades de impacto local e a competência dos municípios. Também aprovou critérios para o gerenciamento de lixiviados de aterros sanitários.",
    nextStep: "Conferir o texto oficial, os anexos e a vigência antes de mudar o enquadramento de um processo.",
    publishedOn: "2026-11-27",
    source: {
      label: "Agência Pará",
      url: "https://agenciapara.com.br/noticia/80822/coema-atualiza-tipologias-de-licenciamento-ambiental-de-impacto-local-e-criterios-para-gestao-de-efluentes",
    },
  },
  {
    id: "pa-car-pra-whatsapp-2026-11",
    kind: "lembrete",
    category: "Ambiental",
    title: "Atualizar o telefone para receber avisos do CAR e do PRA",
    summary: "A Semas do Pará passou a enviar avisos por WhatsApp aos usuários vinculados ao CAR ou ao PRA. Os prazos não mudam, e documentos, retificações e outras providências continuam no Portal de Serviços.",
    nextStep: "Conferir em Meu perfil → Editar meu perfil → Telefone(s). Não enviar documentos nem fazer pagamentos pelo WhatsApp.",
    publishedOn: "2026-11-27",
    source: {
      label: "Agência Pará",
      url: "https://agenciapara.com.br/noticia/80821/semas-passa-a-enviar-avisos-do-cadastro-ambiental-rural-pelo-whatsapp",
    },
  },
];

export function formatPublicNoticeDate(isoDate: string): string {
  return isoDate.split("-").reverse().join("/");
}
