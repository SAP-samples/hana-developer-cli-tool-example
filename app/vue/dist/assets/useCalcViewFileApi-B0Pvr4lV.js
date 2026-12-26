import{_r as e,gr as t}from"./index-Bnq4WuDt.js";function n(){try{return e().getApiBaseUrl()}catch{return``}}function r(){let{fetchDirect:e,execute:r}=t();async function i(t){let n=encodeURIComponent(t);return e(`/hana/calcview/project/list?path=${n}`)}async function a(t){if(!t)return[];let n=encodeURIComponent(t);return e(`/hana/calcview/project/artifacts?path=${n}`)}async function o(t,n){let r=`/hana/calcview/project/read?file=${encodeURIComponent(t)}`;return n&&(r+=`&base=${encodeURIComponent(n)}`),e(r)}async function s(e,t,r){let i=await fetch(`${n()}/hana/calcview/project/write`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify({file:e,xml:t,base:r})});if(!i.ok){let e=await i.json().catch(()=>({error:i.statusText}));throw Error(e.error||`${i.status} ${i.statusText}`)}return i.json()}async function c(t){let n=new URLSearchParams({name:t.name});t.schema&&n.set(`schema`,t.schema),t.type&&n.set(`type`,t.type);try{return await e(`/hana/calcview/datasources/columns?${n.toString()}`)}catch{return{columns:[],parameters:[]}}}async function l(t){try{let n=t?`?schema=${encodeURIComponent(t)}`:``;return await e(`/hana/calcview/runtime/list${n}`)}catch{try{return await r(`calcViewAnalyzer`,{view:`*`,limit:200})}catch{return[]}}}async function u(t,n){let r=new URLSearchParams({name:t});return n&&r.set(`schema`,n),e(`/hana/calcview/runtime/read?${r.toString()}`)}return{listProjectFiles:i,listProjectArtifacts:a,readProjectFile:o,writeProjectFile:s,getDataSourceColumns:c,listRuntimeViews:l,readRuntimeView:u}}function i(e){let{name:t,dataCategory:n,description:r,initialNode:i,starJoin:a}=e,o=a?``:n===`DIMENSION`?` outputViewType="Projection" dimensionType="STANDARD"`:` outputViewType="Aggregation"`,s=``,c=``,l=``;if(i!==`none`){let e={projection:`Calculation:ProjectionView`,aggregation:`Calculation:AggregationView`,join:`Calculation:JoinView`,union:`Calculation:UnionView`,rank:`Calculation:RankView`,tableFunction:`Calculation:TableFunctionView`}[i]||`Calculation:ProjectionView`,t=`${i.charAt(0).toUpperCase()+i.slice(1)}_1`,n=i===`join`?` cardinality="C1_1" joinType="inner"`:``;l=` id="${t}"`,s=`
    <calculationView xsi:type="${e}" id="${t}"${n}>
      <viewAttributes/>
      <calculatedViewAttributes/>
    </calculationView>`,c=`
      <shape expanded="true" modelObjectName="${t}" modelObjectNameSpace="CalculationView">
        <upperLeftCorner x="220" y="250"/>
      </shape>`}return`<?xml version="1.0" encoding="UTF-8"?>
<Calculation:scenario xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:Calculation="http://www.sap.com/ndb/BiModelCalculation.ecore" id="${t}" applyPrivilegeType="NONE" dataCategory="${n}" schemaVersion="3.0"${o} defaultClient="$$client$$" visibility="reportingEnabled" calculationScenarioType="TREE_BASED" enforceSqlExecution="false">
  <descriptions defaultDescription="${r||t}"/>
  <localVariables/>
  <variableMappings/>
  <dataSources/>
  <calculationViews>${s}
  </calculationViews>
  <logicalModel${l}>
    <attributes/>
    <calculatedAttributes/>
    <baseMeasures/>
    <calculatedMeasures/>
    <restrictedMeasures/>
    <localDimensions/>${a?`
    <sharedDimensions/>`:``}
  </logicalModel>
  <layout>
    <shapes>
      <shape expanded="true" modelObjectName="Output" modelObjectNameSpace="MeasureGroup">
        <upperLeftCorner x="220" y="60"/>
      </shape>${c}
    </shapes>
  </layout>
</Calculation:scenario>
`}export{r as n,i as t};