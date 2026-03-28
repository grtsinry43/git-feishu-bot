export interface QueryItem {
  refLabel: string;
  url: string;
  title: string;
  meta?: string;
  warning?: string;
}

export interface QuerySection {
  title: string;
  items: QueryItem[];
  moreCount?: number;
}

export interface QueryResult {
  sections: QuerySection[];
  errors: string[];
}
