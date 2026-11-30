export type PublicNotice = {
  id: string;
  kind: "alerta" | "lembrete" | "comunicado";
  company?: string;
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
    id: "igarape-acu-espaco-vida-lo-doe-1399944",
    kind: "alerta",
    category: "Ambiental",
    company: "Clínica Espaço Vida Ltda. · Igarapé-Açu",
    title: "Concessão da LO 02/2025 publicada no Diário Oficial",
    summary: "A edição nº 36.858 do Diário Oficial do Pará publicou a concessão da Licença de Operação nº 02/2025, processo 279/2023, com validade informada até 13/12/2026.",
    nextStep: "Guardar o recorte oficial. O aviso comprova a publicação da concessão, não a renovação da licença.",
    publishedOn: "2026-11-30",
    source: {
      label: "Diário Oficial do Pará · pág. 163",
      url: "https://www.ioepa.com.br/pages/2026/2026.11.30.DOE.pdf#page=163",
    },
  },
  {
    id: "benevides-teu-acai-lo-doe-1399018",
    kind: "alerta",
    category: "Ambiental",
    company: "Teu Açaí · Benevides",
    title: "Concessão de LO publicada no Diário Oficial",
    summary: "O Diário Oficial do Pará publicou a concessão da LO nº 202600000137, processo L202600002039.",
    nextStep: "Guardar o recorte oficial e conferir no órgão emissor se é necessário juntá-lo ao processo.",
    publishedOn: "2026-11-26",
    source: {
      label: "Diário Oficial do Pará · pág. 97",
      url: "https://www.ioepa.com.br/pages/2026/2026.11.26.DOE.pdf#page=97",
    },
  },
  {
    id: "pa-coema-impacto-local-2026-11",
    kind: "comunicado",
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
