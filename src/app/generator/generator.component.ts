import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, FormArray, Validators, FormGroup, AbstractControl } from '@angular/forms';
import { CommonModule } from '@angular/common';

@Component({
    selector: 'app-generator',
    standalone: true,
    imports: [ReactiveFormsModule, CommonModule],
    templateUrl: './generator.component.html',
    styles: ``
})
export class GeneratorComponent {
    private fb = inject(FormBuilder);
    form = this.fb.group({
        operationType: ['query', Validators.required],
        operationName: ['', Validators.required],
        returnTypeName: ['', Validators.required],
        inputs: this.fb.array([]),
        outputs: this.fb.array([])
    });
    get inputs() { return this.form.get('inputs') as FormArray; }
    get outputs() { return this.form.get('outputs') as FormArray; }
    createFieldGroup() {
        return this.fb.group({
            name: ['', Validators.required],
            type: ['String', Validators.required],
            required: [false],
            isList: [false],
            typeName: [''],
            subFields: this.fb.array([])
        });
    }
    addInput() {
        this.inputs.push(this.createFieldGroup());
    }
    removeInput(index: number) {
        this.inputs.removeAt(index);
    }
    addOutput() {
        this.outputs.push(this.createFieldGroup());
    }
    removeOutput(index: number) {
        this.outputs.removeAt(index);
    }
    getSubFields(control: AbstractControl): FormArray {
        return control.get('subFields') as FormArray;
    }
    addSubField(control: AbstractControl) {
        const arr = this.getSubFields(control);
        arr.push(this.createFieldGroup());
    }
    removeSubField(control: AbstractControl, index: number) {
        const arr = this.getSubFields(control);
        arr.removeAt(index);
    }
    copyToClipboard(text: string) {
        navigator.clipboard.writeText(text).then(() => { }).catch(err => console.error(err));
    }
    get gqlTypesOutput(): string {
        const { returnTypeName } = this.form.value;
        const inputs = this.inputs.value;
        const outputs = this.outputs.value;
        const mainReturnName = returnTypeName || '';
        if (!mainReturnName) return '# Types will appear here...';
        const mainReturnPascal = this.toPascal(mainReturnName);
        const typeDefinitions = new Map<string, string>();
        const processFields = (startFields: any[], parentTypeName: string) => {
            if (typeDefinitions.has(parentTypeName)) return;
            const fieldsBody = startFields.map((f: any) => {
                let fieldType = f.type;
                if (f.type === 'Object' && f.typeName) {
                    const nestedTypeName = this.toPascal(f.typeName);
                    fieldType = nestedTypeName;
                    if (f.subFields && f.subFields.length > 0) processFields(f.subFields, nestedTypeName);
                }
                return `  ${f.name}: ${f.isList ? `[${fieldType}]` : fieldType}`;
            }).join('\n');
            typeDefinitions.set(parentTypeName, `type ${parentTypeName} {\n${fieldsBody}\n}`);
        };
        processFields(outputs, mainReturnPascal);
        const inputDefinitions = new Map<string, string>();
        const processInputFields = (startFields: any[], parentTypeName: string) => {
            if (inputDefinitions.has(parentTypeName)) return;
            const fieldsBody = startFields.map((f: any) => {
                let fieldType = f.type;
                if (f.type === 'Object' && f.typeName) {
                    const nestedInputName = this.toPascal(f.typeName) + 'Input';
                    fieldType = nestedInputName;
                    if (f.subFields && f.subFields.length > 0) processInputFields(f.subFields, nestedInputName);
                }
                return `  ${f.name}: ${fieldType}${f.required ? '!' : ''}`;
            }).join('\n');
            inputDefinitions.set(parentTypeName, `input ${parentTypeName} {\n${fieldsBody}\n}`);
        };
        inputs.forEach((i: any) => {
            if (i.type === 'Object' && i.typeName && i.subFields) {
                const nestedName = this.toPascal(i.typeName) + 'Input';
                processInputFields(i.subFields, nestedName);
            }
        });
        return `# GraphQL Types\n\n${Array.from(typeDefinitions.values()).join('\n\n')}\n\n${Array.from(inputDefinitions.values()).join('\n\n')}`.trim();
    }
    get gqlOperationOutput(): string {
        const { operationType, operationName, returnTypeName } = this.form.value;
        const inputs = this.inputs.value;
        const opName = operationName || '';
        const mainReturnName = returnTypeName || '';
        if (!opName || !mainReturnName) return '# Operation will appear here...';
        const operationUpper = operationType === 'mutation' ? 'Mutation' : 'Query';
        const mainReturnPascal = this.toPascal(mainReturnName);
        const argsString = inputs.length > 0
            ? `(${inputs.map((i: any) => {
                let t = i.type;
                if (i.type === 'Object' && i.typeName) t = this.toPascal(i.typeName) + 'Input';
                return `${i.name}: ${t}${i.required ? '!' : ''}`;
            }).join(', ')})`
            : '';
        return `${opName}${argsString}: ${mainReturnPascal}`;
    }
    get tsInterfacesOutput(): string {
        const { operationName, returnTypeName } = this.form.value;
        const inputs = this.inputs.value;
        const outputs = this.outputs.value;
        const opName = operationName || '';
        const mainReturnName = returnTypeName || '';
        if (!opName || !mainReturnName) return '// Interfaces will appear here...';
        const mainReturnPascal = this.toPascal(returnTypeName || '');
        const interfaces = new Map<string, string>();
        const processTsInterfaces = (fields: any[], interfaceName: string) => {
            if (interfaces.has(interfaceName)) return;
            const props = fields.map((f: any) => {
                let tsType = this.mapToTsType(f.type);
                if (f.type === 'Object' && f.typeName) {
                    const nestedName = this.toPascal(f.typeName);
                    tsType = nestedName;
                    if (f.subFields && f.subFields.length > 0) processTsInterfaces(f.subFields, nestedName);
                }
                return `  ${f.name}: ${tsType}${f.isList ? '[]' : ''};`;
            }).join('\n');
            interfaces.set(interfaceName, `export interface ${interfaceName} {\n${props}\n}`);
        };
        processTsInterfaces(outputs, mainReturnPascal);
        const processTsInputInterfaces = (fields: any[], interfaceName: string) => {
            if (interfaces.has(interfaceName)) return;
            const props = fields.map((f: any) => {
                let tsType = this.mapToTsType(f.type);
                if (f.type === 'Object' && f.typeName) {
                    const nestedName = this.toPascal(f.typeName) + 'Input';
                    tsType = nestedName;
                    if (f.subFields && f.subFields.length > 0) processTsInputInterfaces(f.subFields, nestedName);
                }
                return `  ${f.name}${f.required ? '' : '?'}: ${tsType};`;
            }).join('\n');
            interfaces.set(interfaceName, `export interface ${interfaceName} {\n${props}\n}`);
        };
        const argsInterfaceName = this.toPascal(opName) + 'Args';
        if (inputs.length > 0) {
            const argsProps = inputs.map((i: any) => {
                let tsType = this.mapToTsType(i.type);
                if (i.type === 'Object' && i.typeName) {
                    const nestedName = this.toPascal(i.typeName) + 'Input';
                    tsType = nestedName;
                    if (i.subFields) processTsInputInterfaces(i.subFields, nestedName);
                }
                return `  ${i.name}${i.required ? '' : '?'}: ${tsType};`;
            }).join('\n');
            interfaces.set(argsInterfaceName, `export interface ${argsInterfaceName} {\n${argsProps}\n}`);
        }
        return Array.from(interfaces.values()).join('\n\n');
    }
    get tsFunctionOutput(): string {
        const { operationName, returnTypeName } = this.form.value;
        const inputs = this.inputs.value;
        const opName = operationName || '';
        const mainReturnName = returnTypeName || '';
        if (!opName || !mainReturnName) return '// Function will appear here...';
        const mainReturnPascal = this.toPascal(mainReturnName);
        const argsInterfaceName = this.toPascal(opName) + 'Args';
        return `/**
 * ${opName}Resolver
 * @param parent
 * @param args
 * @param context
 * @returns Promise<${mainReturnPascal}>
 */
${opName}Resolver : async (
  parent: any, 
  args: ${inputs.length > 0 ? argsInterfaceName : '{}'},
  context: any
): Promise<${mainReturnPascal}> => {
  // TODO: Implement logic
  throw new Error('Not implemented');
};`;
    }

    private mapToTsType(gqlType: string): string {
        switch (gqlType) {
            case 'String': return 'string';
            case 'Int': return 'number';
            case 'Float': return 'number';
            case 'Boolean': return 'boolean';
            case 'ID': return 'string';
            case 'Object': return 'any';
            default: return 'any';
        }
    }

    private toPascal(str: string): string {
        return str ? str.charAt(0).toUpperCase() + str.slice(1) : '';
    }
}
