"""Rebuild trusted presentation templates and initial CMS content from the public HTML."""
import json
import re
from html.parser import HTMLParser
from pathlib import Path
from uuid import uuid5, NAMESPACE_URL
from urllib.parse import urljoin

root = Path(__file__).resolve().parents[1]
templates, records = {}, []
void = set("area base br col embed hr img input link meta param source track wbr".split())


class Tree(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.stack = [["root", {}, []]]
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        node = [tag, dict(attrs), []]
        self.stack[-1][2].append(node)
        if tag not in void:
            self.stack.append(node)

    def handle_endtag(self, tag):
        if self.stack[-1][0] == tag:
            self.stack.pop()

    def handle_data(self, value):
        self.stack[-1][2].append(value)


def nodes(tree):
    if isinstance(tree, list):
        yield tree
        for child in tree[2]:
            yield from nodes(child)


def words(tree):
    return tree if isinstance(tree, str) else "".join(words(c) for c in tree[2])


def find(tree, tags):
    return next((n for n in nodes(tree) if n[0] in tags), ["", {}, []])


def record(kind, slug, title, data):
    row = dict(id=str(uuid5(NAMESPACE_URL, "raanet/"+kind+"/"+slug)), kind=kind,
               slug=slug, title=title, visible=True, position=len(records)*10, data=data)
    records.append(row)
    return row


def url(value, path):
    if value.startswith("#"):
        return value
    return urljoin("/"+path, value).lstrip("/")


def template(tree, key, path):
    fields = []
    def field(label, value, typ):
        fields.append(dict(label=label, value=value, type=typ))
        return {"field":len(fields)-1}
    def walk(n):
        if isinstance(n, str):
            return n if not n.strip() else field("Text", n, "text")
        tag, attrs, children = n
        attrs = attrs.copy()
        for a in ("src", "alt", "href"):
            if a in attrs:
                attrs[a] = field({"src":"Image","alt":"Image description","href":"Link"}[a],
                                  attrs[a] if a=="alt" else url(attrs[a], path), a)
        return [tag, attrs, [walk(c) for c in children]]
    templates[key] = dict(tree=walk(tree), fields=fields)
    return dict(type="template", template=key, values=[f["value"] for f in fields], visible=True)


for slug, title in (("home","Home"),("about","About Us"),("projects","Our Projects"),
                    ("programmes","Our Programs"),("news","News & Updates"),("contact","Contact Us")):
    path = "index.html" if slug=="home" else "html/"+slug+".html"
    tree = Tree((root/path).read_text(encoding="utf8")).stack[0]
    main = find(tree, ["main"])
    blocks = []
    for idx, section in enumerate(n for n in main[2] if isinstance(n,list)):
        # Keep existing CMS template IDs after removing the home-6 founders section.
        key = slug+"-"+str(idx + 1 if slug == "home" and idx >= 6 else idx)
        block = template(section,key,path)
        block["title"] = words(find(section,["h1","h2"])).strip() or title
        blocks.append(block)
    if slug=="news":
        blocks.append(dict(type="news",title="Latest updates",visible=True))
    desc = next(n[1]["content"] for n in nodes(tree) if n[0]=="meta" and n[1].get("name")=="description")
    record("pages",slug,title,dict(blocks=blocks,nav=True,source=slug,meta_title=words(find(tree,["title"])),description=desc))
    for node in nodes(main):
        classes = node[1].get("class","").split()
        kind = next((k for cls,k in [("programme-detail","programmes"),("founder-card","founders"),
                        ("feature-project","projects"),("hero-slide","slides")] if cls in classes),None)
        if not kind:
            continue
        img=find(node,["img"])[1]
        title2=words(find(node,["h2","h3"])) or img.get("src","").split("/")[-1].split(".")[0].replace("-"," ").title()
        ps=[words(n) for n in nodes(node) if n[0]=="p"]
        row=record(kind,node[1].get("id") or re.sub("[^a-z0-9]+","-",title2.lower()).strip("-"),title2,
               dict(image=url(img.get("src",""),path),alt=img.get("alt") or title2,body="\n\n".join(ps)))

record("settings","site","Site settings",dict(name="Rural Advancement Africa Network (RAANET)",logo="assets/raanet-logo.jpeg",
       email="rwedi.info@gmail.com",phone="0789 033 226",whatsapp="256789033226",
       address="Proposed headquarters: Kasese Municipality, Kasese District, Uganda",
       hours="Monday – Friday: 8:00am – 5:00pm\nSaturday – Sunday: Closed",
       footer="Building sustainable social and economic development"))
record("flags","whatsapp","WhatsApp contact link",{})
record("flags","news","News articles",{})
for kind in ["slides","programmes","projects","founders"]:
    for index,row in enumerate(r for r in records if r["kind"]==kind):
        row["data"]["templateIndex"]=index
        row["data"]["original"]={**row["data"],"title":row["title"]}

for file,data in [("js/templates.json",templates),("admin/initial.json",records)]:
    target=root/file
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":")),encoding="utf8")
out=root/"db/seed/001_content.sql"
out.parent.mkdir(parents=True,exist_ok=True)
out.write_text("insert into public.cms_content (id,kind,slug,title,visible,position,data)\nselect id,kind,slug,title,visible,position,data from jsonb_to_recordset($seed$"+json.dumps(records,ensure_ascii=False)+"$seed$::jsonb) as r(id uuid, kind text, slug text, title text, visible boolean, position integer, data jsonb) on conflict do nothing;\n",encoding="utf8")
