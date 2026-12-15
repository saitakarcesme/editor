import { transform } from "sucrase";
self.compile = (s) => transform(s, { transforms: ["typescript"] }).code;
