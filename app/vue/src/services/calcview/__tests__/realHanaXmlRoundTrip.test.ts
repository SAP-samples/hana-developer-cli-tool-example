import { describe, it, expect } from 'vitest'
import { parseCalcView } from '../xmlParser'
import { serializeCalcView } from '../xmlSerializer'

describe('Real SAP HANA Cloud / BAS .hdbcalculationview XML Round-Trip', () => {
  it('parses and round-trips JoinView with asymmetric join columns (JOIN$LEFT$RIGHT), # prefixes, and CN_N cardinality', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Calculation:scenario xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:Calculation="http://www.sap.com/ndb/BiModelCalculation.ecore" id="sap.epm::BUYER" dataCategory="DIMENSION" schemaVersion="3.0" outputViewType="Projection">
  <descriptions defaultDescription="Buyer Join"/>
  <localVariables/>
  <variableMappings/>
  <dataSources>
    <DataSource id="MD.Addresses" type="DATA_BASE_TABLE"><resourceUri>MD.Addresses</resourceUri></DataSource>
    <DataSource id="MD.BusinessPartner" type="DATA_BASE_TABLE"><resourceUri>MD.BusinessPartner</resourceUri></DataSource>
  </dataSources>
  <calculationViews>
    <calculationView xsi:type="Calculation:JoinView" id="Join_1" joinType="leftOuter" cardinality="CN_N" dynamic="true">
      <viewAttributes>
        <viewAttribute id="CITY"/>
        <viewAttribute id="PARTNERID"/>
        <viewAttribute hidden="true" id="JOIN$ADDRESSID$ADDRESSES.ADDRESSID"/>
      </viewAttributes>
      <calculatedViewAttributes/>
      <input node="#MD.Addresses">
        <mapping xsi:type="Calculation:AttributeMapping" target="CITY" source="CITY"/>
        <mapping xsi:type="Calculation:AttributeMapping" target="JOIN$ADDRESSID$ADDRESSES.ADDRESSID" source="ADDRESSID"/>
      </input>
      <input node="#MD.BusinessPartner">
        <mapping xsi:type="Calculation:AttributeMapping" target="PARTNERID" source="PARTNERID"/>
        <mapping xsi:type="Calculation:AttributeMapping" target="JOIN$ADDRESSID$ADDRESSES.ADDRESSID" source="ADDRESSES.ADDRESSID"/>
      </input>
      <joinAttribute name="JOIN$ADDRESSID$ADDRESSES.ADDRESSID"/>
    </calculationView>
  </calculationViews>
  <logicalModel id="Join_1">
    <attributes>
      <attribute id="PARTNERID" key="true" order="1">
        <descriptions defaultDescription="Partner ID"/>
        <keyMapping columnObjectName="Join_1" columnName="PARTNERID"/>
      </attribute>
      <attribute id="CITY" order="2">
        <descriptions defaultDescription="City"/>
        <keyMapping columnObjectName="Join_1" columnName="CITY"/>
      </attribute>
    </attributes>
  </logicalModel>
</Calculation:scenario>`

    const model = parseCalcView(xml)
    const join = model.calculationViews[0]
    expect(join.inputs[0].node).toBe('MD.Addresses')
    expect(join.inputs[1].node).toBe('MD.BusinessPartner')
    expect(join.outputColumns.map(c => c.id)).toEqual(['CITY', 'PARTNERID'])
    expect(join.joinConfig?.joinType).toBe('leftOuter')
    expect(join.joinConfig?.cardinality).toBe('N..M')
    expect(join.joinConfig?.dynamic).toBe(true)
    expect(join.joinConfig?.conditions).toEqual([
      { leftColumn: 'ADDRESSID', rightColumn: 'ADDRESSES.ADDRESSID', operator: '=' }
    ])
    expect(model.logicalModel.attributes[0].isKey).toBe(true)

    const outXml = serializeCalcView(model)
    expect(outXml).toContain('cardinality="CN_N"')
    expect(outXml).toContain('columnObjectName="Join_1"')
    expect(outXml).toContain('JOIN$ADDRESSID$ADDRESSES.ADDRESSID')

    const reparsed = parseCalcView(outXml)
    expect(reparsed.calculationViews[0].joinConfig?.conditions).toEqual([
      { leftColumn: 'ADDRESSID', rightColumn: 'ADDRESSES.ADDRESSID', operator: '=' }
    ])
    expect(reparsed.logicalModel.attributes[0].isKey).toBe(true)
  })

  it('parses and round-trips NonEquiJoinView with joinExpression', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Calculation:scenario xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:Calculation="http://www.sap.com/ndb/BiModelCalculation.ecore" id="NEE_CV" dataCategory="CUBE" schemaVersion="3.0">
  <dataSources>
    <DataSource id="PRICES"><resourceUri>PRICES</resourceUri></DataSource>
    <DataSource id="ORDERS"><resourceUri>ORDERS</resourceUri></DataSource>
  </dataSources>
  <calculationViews>
    <calculationView xsi:type="Calculation:NonEquiJoinView" id="NonEquiJoin_1" cardinality="C1_N" joinType="inner">
      <viewAttributes>
        <viewAttribute id="PRODUCT"/>
        <viewAttribute id="PRICE" aggregationType="sum"/>
      </viewAttributes>
      <input node="PRICES"><mapping xsi:type="Calculation:AttributeMapping" target="PRODUCT" source="PRODUCT"/><mapping xsi:type="Calculation:AttributeMapping" target="PRICE" source="PRICE"/></input>
      <input node="ORDERS"/>
      <joinExpression>"PRICES"."COUNTRY"="ORDERS"."COUNTRY" and "PRICES"."PRICE"&gt;"ORDERS"."MEAN_PRICE"</joinExpression>
    </calculationView>
  </calculationViews>
  <logicalModel id="NonEquiJoin_1"/>
</Calculation:scenario>`

    const model = parseCalcView(xml)
    const node = model.calculationViews[0]
    expect(node.type).toBe('nonEquiJoin')
    expect(node.joinConfig?.conditions).toHaveLength(2)
    expect(node.joinConfig?.conditions[1].operator).toBe('>')

    const outXml = serializeCalcView(model)
    expect(outXml).toContain('Calculation:NonEquiJoinView')
    expect(outXml).toContain('<joinExpression>')
    const reparsed = parseCalcView(outXml)
    expect(reparsed.calculationViews[0].joinConfig?.joinExpression).toContain('MEAN_PRICE')
  })

  it('parses and round-trips UnionView with ConstantAttributeMapping, NULLs, and pruningTable', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Calculation:scenario xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:Calculation="http://www.sap.com/ndb/BiModelCalculation.ecore" id="UNION_PRUNING" dataCategory="CUBE" schemaVersion="3.0" pruningTable="PRUNING_CFG">
  <dataSources>
    <DataSource id="CURR_SALES"><resourceUri>CURR_SALES</resourceUri></DataSource>
    <DataSource id="OLD_SALES"><resourceUri>OLD_SALES</resourceUri></DataSource>
  </dataSources>
  <calculationViews>
    <calculationView xsi:type="Calculation:UnionView" id="Union_1">
      <viewAttributes>
        <viewAttribute id="PRODUCT"/>
        <viewAttribute id="CURR_AMT"/>
        <viewAttribute id="OLD_AMT"/>
        <viewAttribute datatype="NVARCHAR" length="7" id="SOURCE"/>
      </viewAttributes>
      <input node="CURR_SALES" emptyUnionBehavior="NO_ROW">
        <mapping xsi:type="Calculation:AttributeMapping" target="PRODUCT" source="PRODUCT"/>
        <mapping xsi:type="Calculation:AttributeMapping" target="CURR_AMT" source="AMOUNT"/>
        <mapping xsi:type="Calculation:ConstantAttributeMapping" target="OLD_AMT" null="true" value=""/>
        <mapping xsi:type="Calculation:ConstantAttributeMapping" target="SOURCE" null="false" value="CURRENT"/>
      </input>
      <input node="OLD_SALES" emptyUnionBehavior="NO_ROW">
        <mapping xsi:type="Calculation:AttributeMapping" target="PRODUCT" source="PRODUCT"/>
        <mapping xsi:type="Calculation:ConstantAttributeMapping" target="CURR_AMT" null="true" value=""/>
        <mapping xsi:type="Calculation:AttributeMapping" target="OLD_AMT" source="AMOUNT"/>
        <mapping xsi:type="Calculation:ConstantAttributeMapping" target="SOURCE" null="false" value="OLD"/>
      </input>
    </calculationView>
  </calculationViews>
  <logicalModel id="Union_1"/>
</Calculation:scenario>`

    const model = parseCalcView(xml)
    expect(model.pruningTable).toBe('PRUNING_CFG')
    const union = model.calculationViews[0]
    expect(union.type).toBe('union')
    expect(union.inputs[0].mappings).toHaveLength(4)
    expect(union.inputs[0].mappings![3]).toEqual({
      type: 'constant',
      target: 'SOURCE',
      constantValue: 'CURRENT',
      isNull: false
    })
    expect(union.inputs[0].mappings![2].isNull).toBe(true)

    const outXml = serializeCalcView(model)
    expect(outXml).toContain('pruningTable="PRUNING_CFG"')
    expect(outXml).toContain('Calculation:ConstantAttributeMapping')
    const reparsed = parseCalcView(outXml)
    expect(reparsed.calculationViews[0].inputs[1].mappings![3].constantValue).toBe('OLD')
  })

  it('parses and round-trips RankView, WindowFunctionView, and TableFunctionView', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Calculation:scenario xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:Calculation="http://www.sap.com/ndb/BiModelCalculation.ecore" xmlns:Variable="http://www.sap.com/ndb/BiModelVariable.ecore" id="ADVANCED_NODES" dataCategory="CUBE" schemaVersion="3.0">
  <localVariables>
    <variable id="IP_PREFIX" parameter="true">
      <descriptions defaultDescription="Prefix"/>
      <variableProperties datatype="NVARCHAR" length="10" mandatory="true" defaultValue="PRE_">
        <valueDomain type="empty"/>
        <selection multiLine="false" type="SingleValue"/>
      </variableProperties>
    </variable>
  </localVariables>
  <dataSources>
    <DataSource id="RAW_SALES"><resourceUri>RAW_SALES</resourceUri></DataSource>
  </dataSources>
  <calculationViews>
    <calculationView xsi:type="Calculation:TableFunctionView" id="TF_1" tableFunctionName="ns::fn_enrich">
      <viewAttributes>
        <viewAttribute id="PRODUCT"/>
        <viewAttribute id="DATE"/>
        <viewAttribute id="AMOUNT"/>
      </viewAttributes>
      <input node="RAW_SALES" tableParameterName="IT_SALES"/>
      <variableMapping xsi:type="Variable:VariableMapping">
        <targetVariable name="IV_PREFIX"/>
        <localVariable>IP_PREFIX</localVariable>
      </variableMapping>
    </calculationView>
    <calculationView xsi:type="Calculation:WindowFunctionView" id="Win_1">
      <viewAttributes>
        <viewAttribute id="PRODUCT"/>
        <viewAttribute id="DATE"/>
        <viewAttribute id="AMOUNT"/>
      </viewAttributes>
      <input node="TF_1"/>
      <functions>
        <function name="LAG">
          <arguments><argument>"AMOUNT"</argument><argument>1</argument></arguments>
          <resultColumn datatype="DECIMAL" length="12" scale="2">PREV_AMOUNT</resultColumn>
        </function>
      </functions>
      <orderAttributes><orderAttribute direction="ASC">DATE</orderAttribute></orderAttributes>
      <partitionAttributes><partitionAttribute>PRODUCT</partitionAttribute></partitionAttributes>
    </calculationView>
    <calculationView xsi:type="Calculation:RankView" id="Rank_1">
      <viewAttributes>
        <viewAttribute id="PRODUCT"/>
        <viewAttribute id="AMOUNT"/>
      </viewAttributes>
      <input node="Win_1"/>
      <rankingFilter type="DENSE_RANK" offset="0" offsetReference="FRONT" dynamicPartitionAttributes="false">
        <partitionViewAttributeName id="PRODUCT"/>
        <order byViewAttributeName="AMOUNT" direction="DESC"/>
        <rankThreshold value="5"/>
        <rankViewAttributeName>SALES_RANK</rankViewAttributeName>
      </rankingFilter>
    </calculationView>
  </calculationViews>
  <logicalModel id="Rank_1"/>
</Calculation:scenario>`

    const model = parseCalcView(xml)
    expect(model.localVariables).toHaveLength(1)
    expect(model.localVariables[0].id).toBe('IP_PREFIX')
    expect(model.localVariables[0].defaultValue).toBe('PRE_')
    expect(model.localVariables[0].mandatory).toBe(true)

    const tf = model.calculationViews[0]
    expect(tf.type).toBe('tableFunction')
    expect(tf.tableFunctionConfig?.functionName).toBe('ns::fn_enrich')
    expect(tf.inputs[0].tableParameterName).toBe('IT_SALES')
    expect(tf.tableFunctionConfig?.parameterMappings).toEqual([
      { paramName: 'IV_PREFIX', value: 'IP_PREFIX', isVariable: true }
    ])

    const win = model.calculationViews[1]
    expect(win.type).toBe('windowFunction')
    expect(win.windowFunctionConfig?.functions[0].name).toBe('LAG')
    expect(win.windowFunctionConfig?.functions[0].resultColumn).toBe('PREV_AMOUNT')
    expect(win.windowFunctionConfig?.partitionColumns).toEqual(['PRODUCT'])

    const rank = model.calculationViews[2]
    expect(rank.type).toBe('rank')
    expect(rank.rankConfig?.rankType).toBe('DENSE_RANK')
    expect(rank.rankConfig?.count).toBe(5)
    expect(rank.rankConfig?.rankColumnName).toBe('SALES_RANK')
    expect(rank.rankConfig?.partitionColumns).toEqual(['PRODUCT'])

    const outXml = serializeCalcView(model)
    const reparsed = parseCalcView(outXml)
    expect(reparsed.calculationViews[0].tableFunctionConfig?.functionName).toBe('ns::fn_enrich')
    expect(reparsed.calculationViews[1].windowFunctionConfig?.functions[0].resultColumn).toBe('PREV_AMOUNT')
    expect(reparsed.calculationViews[2].rankConfig?.count).toBe(5)
    expect(reparsed.localVariables[0].defaultValue).toBe('PRE_')
  })

  it('parses and round-trips Star Join, Currency Conversion, Data Masking, and inlineHierarchy', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Calculation:scenario xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:Calculation="http://www.sap.com/ndb/BiModelCalculation.ecore" xmlns:Dimension="http://www.sap.com/ndb/BiModelDimension.ecore" xmlns:Conversion="http://www.sap.com/ndb/BiModelConversion.ecore" id="STAR_MASK_CONV" dataCategory="CUBE" schemaVersion="3.0" maskMode="SESSIONUSER">
  <dataSources>
    <DataSource id="FACT_SALES"><resourceUri>FACT_SALES</resourceUri></DataSource>
  </dataSources>
  <inlineHierarchy xsi:type="Dimension:ParentChildHierarchy" id="ORG_HIER" aggregateAllNodes="true" orphanedNodesHandling="ROOT_NODES" cycleHandling="BREAKUP">
    <descriptions defaultDescription="Org Hierarchy"/>
    <attributeParentPair attribute="EMP_ID" parentAttribute="MGR_ID"/>
  </inlineHierarchy>
  <logicalModel id="FACT_SALES">
    <attributes>
      <attribute id="EMP_ID" order="1"><keyMapping columnObjectName="FACT_SALES" columnName="EMP_ID"/></attribute>
      <attribute id="MGR_ID" order="2"><keyMapping columnObjectName="FACT_SALES" columnName="MGR_ID"/></attribute>
      <attribute id="IBAN" order="3">
        <maskingExpression>LEFT("IBAN", 4) || 'XXXX'</maskingExpression>
        <keyMapping columnObjectName="FACT_SALES" columnName="IBAN"/>
      </attribute>
      <attribute id="CURRENCY" order="4" semanticType="currencyCode">
        <keyMapping columnObjectName="FACT_SALES" columnName="CURRENCY"/>
      </attribute>
      <attribute id="PROD_ID$local"><keyMapping columnObjectName="FACT_SALES" columnName="PROD_ID"/></attribute>
    </attributes>
    <baseMeasures>
      <measure id="AMOUNT" order="5" aggregationType="sum" measureType="amountWithCurrency">
        <measureMapping columnObjectName="FACT_SALES" columnName="AMOUNT"/>
        <measureConversion xsi:type="Conversion:CurrencyConversion" rateType="M" errorHandling="FAIL">
          <sourceCurrency><attribute name="CURRENCY"/></sourceCurrency>
          <targetCurrency parameterName="IP_CURR"/>
        </measureConversion>
      </measure>
    </baseMeasures>
    <sharedDimensions>
      <logicalJoin associatedObjectUri="ns::DIM_PRODUCT">
        <attributes><attributeRef>PROD_ID$local</attributeRef></attributes>
        <associatedAttributeNames><attributeName>PRODUCT_ID</attributeName></associatedAttributeNames>
        <properties joinType="referential" joinOperator="Equal"/>
      </logicalJoin>
    </sharedDimensions>
  </logicalModel>
</Calculation:scenario>`

    const model = parseCalcView(xml)
    expect(model.starJoin).toBe(true)
    expect(model.maskMode).toBe('SESSIONUSER')
    expect(model.logicalModel.hierarchies).toHaveLength(1)
    expect(model.logicalModel.hierarchies[0].parentColumn).toBe('MGR_ID')
    expect(model.logicalModel.hierarchies[0].childColumn).toBe('EMP_ID')
    expect(model.logicalModel.sharedDimensions).toHaveLength(1)
    expect(model.logicalModel.sharedDimensions![0].associatedObjectUri).toBe('ns::DIM_PRODUCT')
    expect(model.logicalModel.sharedDimensions![0].factColumns).toEqual(['PROD_ID'])
    expect(model.logicalModel.attributes.find(a => a.id === 'IBAN')?.maskingExpression).toContain('XXXX')
    expect(model.logicalModel.baseMeasures[0].conversion).toMatchObject({
      type: 'currency',
      sourceUnit: 'CURRENCY',
      sourceUnitIsColumn: true,
      targetUnit: 'IP_CURR',
      targetUnitIsParameter: true
    })

    const outXml = serializeCalcView(model)
    const reparsed = parseCalcView(outXml)
    expect(reparsed.starJoin).toBe(true)
    expect(reparsed.logicalModel.sharedDimensions![0].associatedObjectUri).toBe('ns::DIM_PRODUCT')
    expect(reparsed.logicalModel.baseMeasures[0].conversion?.targetUnit).toBe('IP_CURR')
    expect(reparsed.logicalModel.attributes.find(a => a.id === 'IBAN')?.maskingExpression).toContain('XXXX')
  })
})
