package domain

import (
 "encoding/json"
 "os"
 "testing"
)

func TestVariableCollectionsAndAliases(t *testing.T) {
 raw,err:=os.ReadFile("../../../contracts/sample.variables.document.json");if err!=nil {t.Fatal(err)}
 validator,err:=NewSceneValidator(5<<20,10000,32);if err!=nil{t.Fatal(err)}
 if err=validator.ValidateStructure(raw);err!=nil{t.Fatal(err)}
 for name,mutate:=range map[string]func(map[string]any){
  "missing alias":func(d map[string]any){d["variables"].(map[string]any)["items"].(map[string]any)["alias"].(map[string]any)["values"]=map[string]any{"默认":map[string]any{"alias":"missing"}}},
  "cyclic alias":func(d map[string]any){d["variables"].(map[string]any)["items"].(map[string]any)["base"].(map[string]any)["values"]=map[string]any{"light":map[string]any{"alias":"alias"},"dark":.8}},
  "inactive mode limit":func(d map[string]any){d["variables"].(map[string]any)["items"].(map[string]any)["base"].(map[string]any)["values"].(map[string]any)["light"]=2},
  "boolean type":func(d map[string]any){d["variables"].(map[string]any)["items"].(map[string]any)["shown"].(map[string]any)["values"].(map[string]any)["light"]="true"},
  "invalid scope":func(d map[string]any){d["nodes"].(map[string]any)["frame"].(map[string]any)["variableModes"]=map[string]any{"theme":"missing"}},
  "wrong boolean condition":func(d map[string]any){d["nodes"].(map[string]any)["frame"].(map[string]any)["interactions"].([]any)[0].(map[string]any)["condition"].(map[string]any)["operator"]="gt"},
  "runtime alias range":func(d map[string]any){d["nodes"].(map[string]any)["frame"].(map[string]any)["interactions"].([]any)[0].(map[string]any)["assignment"]=map[string]any{"variableId":"base","value":2}},
 }{t.Run(name,func(t *testing.T){var doc map[string]any;json.Unmarshal(raw,&doc);mutate(doc);bad,_:=json.Marshal(doc);if validator.ValidateStructure(bad)==nil{t.Fatal("invalid variable document accepted")}})}
}
