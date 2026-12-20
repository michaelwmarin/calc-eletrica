export type DiagramCategory =
  | "alimentacao"
  | "disjuntores"
  | "dr"
  | "dps"
  | "subquadros"
  | "reforma";

export interface DiagramSymbolLegend {
  code: string;
  label: string;
  color: string;
}

export type DiagramVariant =
  | "mono-fnpe"
  | "bi-fnpe"
  | "tri-fnpe"
  | "geral-barramentos"
  | "pente-bifasico"
  | "pente-trifasico"
  | "dr-bipolar"
  | "dr-tetrapolar"
  | "dr-grupos"
  | "dr-individual"
  | "dps-mono"
  | "dps-bi"
  | "dps-tri"
  | "subquadro"
  | "reforma-dr-dps"
  | "reforma-circuitos";

export interface WiringDiagram {
  id: string;
  code: string;
  title: string;
  category: DiagramCategory;
  categoryLabel: string;
  system: "Monofásico" | "Bifásico" | "Trifásico" | "Multissistema";
  tags: string[];
  summary: string;
  whenToUse: string;
  howItWorks: string;
  checklist: string[];
  svgVariant: DiagramVariant;
}

export const DIAGRAM_CATEGORIES: { id: "all" | DiagramCategory; label: string }[] = [
  { id: "all", label: "Todos" },
  { id: "alimentacao", label: "Alimentação" },
  { id: "disjuntores", label: "Disjuntores e distribuição" },
  { id: "dr", label: "DR" },
  { id: "dps", label: "DPS" },
  { id: "subquadros", label: "Subquadros" },
  { id: "reforma", label: "Reforma e ampliação" },
];

export const DIAGRAM_LEGEND: DiagramSymbolLegend[] = [
  { code: "F", label: "Fase (cor conforme padrão local)", color: "#ef4444" },
  { code: "N", label: "Neutro (azul-claro)", color: "#38bdf8" },
  { code: "PE", label: "Proteção / Terra (verde)", color: "#22c55e" },
  { code: "DR", label: "Interruptor Diferencial Residual", color: "#f59e0b" },
  { code: "DPS", label: "Proteção contra surtos", color: "#fb7185" },
];

export const WIRING_DIAGRAMS: WiringDiagram[] = [
  {
    id: "alimentacao-monofasica",
    code: "01/16",
    title: "Alimentação monofásica — F+N+PE",
    category: "alimentacao",
    categoryLabel: "Alimentação",
    system: "Monofásico",
    tags: ["F+N+PE", "Entrada", "Barramentos"],
    summary: "Entrada monofásica típica com fase protegida no geral, neutro e PE em barramentos separados.",
    whenToUse: "Novos quadros monofásicos ou conferência de instalações com três condutores de entrada.",
    howItWorks: "A fase atravessa a proteção geral e alimenta os circuitos; neutro e PE seguem seus barramentos próprios.",
    checklist: ["Confirmar identificação e seção dos condutores de entrada.", "Conferir se neutro e PE estão separados no QDC conforme a condição de aterramento.", "Verificar aperto dos barramentos e identificação dos circuitos antes da energização."],
    svgVariant: "mono-fnpe",
  },
  {
    id: "alimentacao-bifasica",
    code: "02/16",
    title: "Alimentação bifásica — 2F+N+PE",
    category: "alimentacao",
    categoryLabel: "Alimentação",
    system: "Bifásico",
    tags: ["2F+N+PE", "230/127 V", "Entrada"],
    summary: "Entrada com duas fases, neutro e PE, reservada ao sistema e tensões efetivamente disponíveis.",
    whenToUse: "Atendimentos bifásicos e quadros que distribuem cargas entre duas fases.",
    howItWorks: "As duas fases alimentam circuitos monofásicos adequadamente distribuídos; neutro e PE permanecem separados.",
    checklist: ["Confirmar tensões fase-fase e fase-neutro com o responsável pela ligação.", "Distribuir cargas e verificar equilíbrio das fases.", "Usar chave de fase comum ou proteção adequada aos polos instalados."],
    svgVariant: "bi-fnpe",
  },
  {
    id: "alimentacao-trifasica",
    code: "03/16",
    title: "Alimentação trifásica — 3F+N+PE",
    category: "alimentacao",
    categoryLabel: "Alimentação",
    system: "Trifásico",
    tags: ["3F+N+PE", "Equilíbrio", "Entrada"],
    summary: "Entrada trifásica com três fases distintas, neutro e PE para distribuição equilibrada.",
    whenToUse: "Quadros trifásicos, cargas polifásicas e circuitos monofásicos distribuídos nas fases.",
    howItWorks: "Os condutores R/S/T passam pela proteção geral e alimentam os dispositivos terminais conforme o esquema de distribuição.",
    checklist: ["Medir tensões entre fases e cada fase/neutro.", "Somar cargas por fase e verificar desequilíbrio aceitável.", "Identificar fases na origem, no quadro e ao longo dos circuitos."],
    svgVariant: "tri-fnpe",
  },
  {
    id: "geral-barramentos",
    code: "04/16",
    title: "Disjuntor geral e barramentos do QDC",
    category: "disjuntores",
    categoryLabel: "Disjuntores e distribuição",
    system: "Multissistema",
    tags: ["Disjuntor geral", "Barramentos", "N/PE"],
    summary: "Proteção geral à entrada e terminais distintos para neutro e condutor de proteção.",
    whenToUse: "Composição básica de quadros novos ou conferência da segregação de barramentos.",
    howItWorks: "A proteção geral secciona as fases antes da distribuição; neutro e PE são aterrado e identificado conforme o esquema da instalação.",
    checklist: ["Confirmar capacidade do barramento para condutores e aperto.", "Separar claramente barramento N e barramento PE.", "Etiquetar alimentação, geral e circuitos derivados."],
    svgVariant: "geral-barramentos",
  },
  {
    id: "pente-bifasico",
    code: "05/16",
    title: "Pente de distribuição bifásico",
    category: "disjuntores",
    categoryLabel: "Disjuntores e distribuição",
    system: "Bifásico",
    tags: ["Pente", "2F", "Distribuição"],
    summary: "Distribuição bifásica em pente próprio, com fases alternadas ou agrupadas conforme o projeto.",
    whenToUse: "Quadros bifásicos com múltiplos polos monopolares em trilho DIN.",
    howItWorks: "Os pentes alimentam os disjuntores terminais; cada fase deve seguir a marcação e o corte adotado no projeto.",
    checklist: ["Usar pentes compatíveis com polos e capacidade dos dispositivos.", "Evitar pontes improvisadas fora da seção prevista.", "Checar fases e neutros antes de instalar tampas ou energizar."],
    svgVariant: "pente-bifasico",
  },
  {
    id: "pente-trifasico",
    code: "06/16",
    title: "Pente de distribuição trifásico",
    category: "disjuntores",
    categoryLabel: "Disjuntores e distribuição",
    system: "Trifásico",
    tags: ["Pente", "3F", "Distribuição"],
    summary: "Pente trifásico e neutro associados à distribuição de circuitos por trilho DIN.",
    whenToUse: "QDC trifásico com múltiplos disjuntores e alimentação equilibrada.",
    howItWorks: "Cada seção do pente entrega uma fase aos terminais correspondentes; neutro segue barramento próprio.",
    checklist: ["Confirmar sequência R/S/T e a identificação das seções do pente.", "Verificar compatibilidade do pente com os disjuntores.", "Balancear cargas monofásicas sem misturar fases indevidamente."],
    svgVariant: "pente-trifasico",
  },
  {
    id: "dr-geral-bipolar",
    code: "07/16",
    title: "DR geral bipolar",
    category: "dr",
    categoryLabel: "DR",
    system: "Monofásico",
    tags: ["DR", "Bipolar", "30 mA"],
    summary: "DR bipolar geral em alimentação monofásica protegendo os circuitos a jusante.",
    whenToUse: "Proteção diferencial geral de quadros monofásicos ou circuitos que exigem coordenação específica.",
    howItWorks: "Fase e neutro passam pelo sensor residual; uma diferença de corrente adequada provoca desarme.",
    checklist: ["Ligar neutro protegido após o DR.", "Não carregar o PE pelo neutro ou DR.", "Testar o mecanismo de teste e verificar compatibilidade de corrente e sensibilidade."],
    svgVariant: "dr-bipolar",
  },
  {
    id: "dr-geral-tetrapolar",
    code: "08/16",
    title: "DR geral tetrapolar",
    category: "dr",
    categoryLabel: "DR",
    system: "Trifásico",
    tags: ["DR", "Tetrapolar", "4P"],
    summary: "DR tetrapolar para sistemas trifásicos com neutro, protegendo fases e neutro no mesmo sensor.",
    whenToUse: "Proteção diferencial residual geral em quadros trifásicos quando prevista pelo projeto.",
    howItWorks: "Os três condutores de fase e o neutro atravessam o DR; fuga diferencial faz o dispositivo desarmar.",
    checklist: ["Confirmar neutro e aterramento compatíveis com o esquema adotado.", "Verificar que o PE não passa pelo sensor.", "Dimensionar coordenação com dispositivos a montante e condicionamento das cargas."],
    svgVariant: "dr-tetrapolar",
  },
  {
    id: "dr-por-grupos",
    code: "09/16",
    title: "DR por grupos de circuitos",
    category: "dr",
    categoryLabel: "DR",
    system: "Multissistema",
    tags: ["DR", "Grupos", "Seletividade"],
    summary: "Divisão da carga protegida em grupos com DR próprios, evitando o desarme integral de todos os circuitos.",
    whenToUse: "Distribuições em que circuitos podem ser segregados por função ou local.",
    howItWorks: "Cada saída de DR protege os circuitos de seu grupo e possui neutro individual a partir da saída do dispositivo.",
    checklist: ["Não misturar neutros de grupos protegidos por DR diferentes.", "Identificar claramente origem e destino de cada neutro.", "Evitar neutralização indevida entre grupos e verificar seletividade."],
    svgVariant: "dr-grupos",
  },
  {
    id: "dr-individual",
    code: "10/16",
    title: "Proteção diferencial residual individual",
    category: "dr",
    categoryLabel: "DR",
    system: "Monofásico",
    tags: ["DR", "Individual", "Circuito"],
    summary: "DR dedicado a um circuito específico, normalmente próximo à carga que exige proteção diferencial.",
    whenToUse: "Tomadas de áreas específicas ou circuitos que precisam de proteção dedicada.",
    howItWorks: "Fase e neutro do circuito passam pelo DR individual, que atua diante de corrente residual.",
    checklist: ["Usar DR compatível com o disjuntor e a carga.", "Manter neutro do circuito associado ao seu próprio DR.", "Identificar o circuito e executar teste funcional antes da energização."],
    svgVariant: "dr-individual",
  },
  {
    id: "dps-monofasico",
    code: "11/16",
    title: "DPS monofásico",
    category: "dps",
    categoryLabel: "DPS",
    system: "Monofásico",
    tags: ["DPS", "Surtos", "PE"],
    summary: "Proteção contra surtos monofásica ligada em paralelo entre fase/neutro e PE.",
    whenToUse: "Quadros com necessidade de proteção coordenada contra sobretensões transitórias.",
    howItWorks: "Em condições normais permanece em alta impedância e conduz ao PE diante de sobretensão.",
    checklist: ["Confirmar Uc e características do DPS para a rede.", "Usar condutores curtos e retilíneos até o PE.", "Verificar proteção de retaguarda e indicação de estado."],
    svgVariant: "dps-mono",
  },
  {
    id: "dps-bifasico",
    code: "12/16",
    title: "DPS bifásico",
    category: "dps",
    categoryLabel: "DPS",
    system: "Bifásico",
    tags: ["DPS", "2F", "PE"],
    summary: "DPS bifásico com derivação das duas fases para o barramento de PE.",
    whenToUse: "Quadros bifásicos com proteção contra surtos em ambas as fases.",
    howItWorks: "As fases são monitoradas por módulos adequados e eventuais sobretensões são desviadas ao PE.",
    checklist: ["Confirmar configuração bifásica do produto e tensões nominal/contínua.", "Manter condutores de proteção curtos e dimensionados.", "Coordenação com dispositivos de retaguarda conforme projeto."],
    svgVariant: "dps-bi",
  },
  {
    id: "dps-trifasico",
    code: "13/16",
    title: "DPS trifásico coordenado com DR e PE",
    category: "dps",
    categoryLabel: "DPS",
    system: "Trifásico",
    tags: ["DPS", "DR", "Barramento PE"],
    summary: "Proteção contra surtos trifásica coordenada com DR geral e barramento PE.",
    whenToUse: "Quadros trifásicos sujeitos a sobretensões e que exigem proteção diferencial coordenada.",
    howItWorks: "DPS desvia surtos ao PE; DR monitora correntes residuais dos circuitos protegidos a jusante.",
    checklist: ["Verificar coordenação DPS/retaguarda e impedância de ligação.", "Garantir barramento PE contínuo e identificado.", "Confirmar polaridade/ordem das fases e teste do DR."],
    svgVariant: "dps-tri",
  },
  {
    id: "subquadro-alimentacao",
    code: "14/16",
    title: "Subquadro alimentado por disjuntor dedicado",
    category: "subquadros",
    categoryLabel: "Subquadros",
    system: "Multissistema",
    tags: ["QDC secundário", "Proteção dedicada", "PE contínuo"],
    summary: "Alimentação de quadro secundário pelo geral com proteção dedicada e PE contínuo.",
    whenToUse: "Edículas, anexos e áreas com um quadro secundário próprio.",
    howItWorks: "O alimentador protegido sai do quadro principal e entrega fases, neutro e PE ao secundário.",
    checklist: ["Validar seção e queda de tensão do alimentador.", "Manter PE contínuo e conexões verificadas.", "Identificar quadro de origem e secundário no diagrama da obra."],
    svgVariant: "subquadro",
  },
  {
    id: "reforma-dr-dps",
    code: "15/16",
    title: "Inclusão de DR e DPS em quadro existente",
    category: "reforma",
    categoryLabel: "Reforma e ampliação",
    system: "Multissistema",
    tags: ["Reforma", "DR", "DPS"],
    summary: "Adição planejada de DR e DPS a um quadro existente sem romper a continuidade de PE.",
    whenToUse: "Adequação de quadros antigos ou acréscimo de proteções em reforma.",
    howItWorks: "Proteções novas são inseridas no fluxo com seccionamento, neutros associados e ligação ao PE.",
    checklist: ["Inventariar circuitos, neutros e esquema de aterramento atuais.", "Desenergizar e impedir reenergização durante a intervenção.", "Executar testes funcionais e atualizar o diagrama/asbuilt."],
    svgVariant: "reforma-dr-dps",
  },
  {
    id: "reforma-circuitos",
    code: "16/16",
    title: "Ampliação segura de circuitos",
    category: "reforma",
    categoryLabel: "Reforma e ampliação",
    system: "Multissistema",
    tags: ["Ampliação", "Capacidade", "Reserva"],
    summary: "Introdução de novos circuitos com proteção adequada e conferência da capacidade do quadro.",
    whenToUse: "Ampliação de cargas em quadros com espaço e capacidade disponíveis.",
    howItWorks: "Novos circuitos são distribuídos por proteção dedicada e alimentados sem sobrecarregar barramentos ou alimentador.",
    checklist: ["Confirmar capacidade térmica do alimentador, barramentos e envolvente.", "Não usar ocupação, neutros ou fases indisponíveis sem projeto.", "Identificar novos circuitos e registrar carga, seção e proteção."],
    svgVariant: "reforma-circuitos",
  },
];
