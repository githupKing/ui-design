import type {DesignDocument} from '@design/document';
export interface ImportedAsset {id:string;type:string;bytes:Uint8Array}
export interface ImportResult {scene:DesignDocument;title:string;assets:ImportedAsset[];warnings:string[];source:string}
