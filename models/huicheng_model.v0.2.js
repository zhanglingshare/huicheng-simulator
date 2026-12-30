/* 由 models/huicheng_model.v0.2.json 生成的浏览器同步镜像；改参数请改 JSON 后重跑 build */
window.HC_MODEL = {
  "schema_version": "huicheng_model.v0.2",
  "version": "v0.2",
  "status": "active（2026-12-30 凌哥授权“你决定，干”落地）",
  "kernel_version": "kernel v1（model.js 未改动）",
  "seed": 42,
  "N": 20000,
  "base": 632.7,
  "target": 1500,
  "noise_sd": 0.08,
  "scope": {
    "space": "惠城高新区",
    "indicator": "规上工业总产值",
    "time": "2030（官方公开目标：突破 1500 亿元；模型仅作参考刻度，非硬约束）",
    "status": "locked_by_decision"
  },
  "paths": [
    {
      "name": "新投产项目",
      "mu": 500,
      "sd": 100,
      "color": "#3b82f6",
      "status": "prior_unverified",
      "source": "model.js DEFAULT_PATHS 情景假设（非实测相关）",
      "scope_note": "新投产项目：增量情景"
    },
    {
      "name": "三大集群",
      "mu": 200,
      "sd": 60,
      "color": "#8b5cf6",
      "status": "prior_unverified",
      "source": "model.js DEFAULT_PATHS 情景假设（非实测相关）",
      "scope_note": "三大集群：电子信息/新能源/先进制造（外需敞口载体）"
    },
    {
      "name": "AI机器人",
      "mu": 100,
      "sd": 40,
      "color": "#06b6d4",
      "status": "prior_unverified",
      "source": "model.js DEFAULT_PATHS 情景假设（非实测相关）",
      "scope_note": "AI机器人：六压未覆盖本路径"
    },
    {
      "name": "服务业带动",
      "mu": 100,
      "sd": 40,
      "color": "#fbbf24",
      "status": "prior_unverified",
      "source": "model.js DEFAULT_PATHS 情景假设（非实测相关）",
      "scope_note": "服务业带动：带动口径，与工业产值存在交叉风险"
    },
    {
      "name": "融深融湾",
      "mu": 50,
      "sd": 30,
      "color": "#f87171",
      "status": "prior_unverified",
      "source": "model.js DEFAULT_PATHS 情景假设（非实测相关）",
      "scope_note": "融深融湾：带动口径，与工业产值存在交叉风险"
    }
  ],
  "pressures": {
    "delay": {
      "name": "投产延期",
      "color": "#ffb347",
      "levels": [
        {
          "level": 0,
          "label": "不延期",
          "drop_vec": [
            0,
            0,
            0,
            0,
            0
          ]
        },
        {
          "level": 1,
          "label": "1/3晚半年",
          "drop_vec": [
            40,
            0,
            0,
            0,
            0
          ]
        },
        {
          "level": 2,
          "label": "一半晚一年",
          "drop_vec": [
            90,
            0,
            0,
            0,
            0
          ]
        },
        {
          "level": 3,
          "label": "关键项目晚两年",
          "drop_vec": [
            180,
            0,
            0,
            0,
            0
          ]
        }
      ],
      "mapping": "作用于新投产项目",
      "note": "现实苗头：固投 -37.1%、财政偏紧，工期最容易滑。",
      "status": "prior_unverified"
    },
    "invest": {
      "name": "招商不及预期",
      "color": "#2ea8ff",
      "levels": [
        {
          "level": 0,
          "label": "100%完成",
          "drop_vec": [
            0,
            0,
            0,
            0,
            0
          ]
        },
        {
          "level": 1,
          "label": "完成80%",
          "drop_vec": [
            0,
            40,
            0,
            0,
            0
          ]
        },
        {
          "level": 2,
          "label": "完成60%",
          "drop_vec": [
            0,
            80,
            0,
            0,
            0
          ]
        },
        {
          "level": 3,
          "label": "完成40%",
          "drop_vec": [
            0,
            120,
            0,
            0,
            0
          ]
        }
      ],
      "mapping": "按完成率比例缩放三大集群路径（μ₂×完成率）",
      "note": "现实苗头：新增规上 75 家目标不低，周边城市都在抢。",
      "status": "prior_unverified"
    },
    "export": {
      "name": "外需走弱",
      "color": "#38e085",
      "levels": [
        {
          "level": 0,
          "label": "维持高增长",
          "drop_vec": [
            0,
            0,
            0,
            0,
            0
          ]
        },
        {
          "level": 1,
          "label": "增速降到8%",
          "drop_vec": [
            0,
            30,
            0,
            0,
            0
          ]
        },
        {
          "level": 2,
          "label": "零增长",
          "drop_vec": [
            0,
            70,
            0,
            0,
            0
          ]
        },
        {
          "level": 3,
          "label": "下降10%",
          "drop_vec": [
            0,
            120,
            0,
            0,
            0
          ]
        }
      ],
      "mapping": "作用于三大集群（外需敏感制造）——v0.2 由融深融湾移入",
      "note": "现实苗头：出口增速 17.6%，但全球复苏缓慢。",
      "status": "prior_unverified"
    },
    "shen": {
      "name": "融深变慢",
      "color": "#a9c6ff",
      "levels": [
        {
          "level": 0,
          "label": "2029如期",
          "drop_vec": [
            0,
            0,
            0,
            0,
            0
          ]
        },
        {
          "level": 1,
          "label": "2030才通",
          "drop_vec": [
            0,
            0,
            0,
            0,
            15
          ]
        },
        {
          "level": 2,
          "label": "2031才通",
          "drop_vec": [
            0,
            0,
            0,
            0,
            30
          ]
        },
        {
          "level": 3,
          "label": "通了客流也低",
          "drop_vec": [
            0,
            0,
            0,
            0,
            45
          ]
        }
      ],
      "mapping": "作用于融深融湾（独立通道）",
      "note": "现实苗头：深惠城际已延期至 2029。",
      "status": "prior_unverified"
    },
    "dragon": {
      "name": "龙头扩产落空",
      "color": "#ff7a2a",
      "levels": [
        {
          "level": 0,
          "label": "如期扩产",
          "drop_vec": [
            0,
            0,
            0,
            0,
            0
          ]
        },
        {
          "level": 1,
          "label": "扩产落空",
          "drop_vec": [
            0,
            50,
            0,
            0,
            0
          ]
        }
      ],
      "mapping": "作用于三大集群；仅 2 档，1 档即满档",
      "note": "现实苗头：龙头要扩产，但订单与产能可能不跟着来。",
      "status": "prior_unverified"
    },
    "commute": {
      "name": "通勤压力",
      "color": "#ff4d4d",
      "levels": [
        {
          "level": 0,
          "label": "畅通",
          "drop_vec": [
            0,
            0,
            0,
            0,
            0
          ]
        },
        {
          "level": 1,
          "label": "通勤+20%",
          "drop_vec": [
            18,
            0,
            0,
            60,
            0
          ]
        },
        {
          "level": 2,
          "label": "通勤+40%",
          "drop_vec": [
            36,
            0,
            0,
            120,
            0
          ]
        },
        {
          "level": 3,
          "label": "通勤+60%",
          "drop_vec": [
            57,
            0,
            0,
            190,
            0
          ]
        }
      ],
      "mapping": "作用于服务业带动（1:1）+ 新投产项目（0.3 倍）双向失血",
      "note": "通勤一压是双向失血：东江湾招工难，江北服务业丢消费。",
      "status": "prior_unverified"
    }
  },
  "decisions": [
    {
      "id": "D1",
      "topic": "口径",
      "decision": "锁定惠城高新区规上工业总产值；632.7 亿为 2025 实测锚（官方 632.69 亿），1500 亿为 2030 官方公开目标（模型仅作参考刻度，非硬约束）；官方公开目标：2026 冲刺 800 亿、2027 进入千亿级园区、2030 突破 1500 亿；服务业带动/融深融湾为带动口径情景假设，与工业产值存在口径交叉风险，已在 paths[].scope_note 标注，模型结构不动。",
      "status": "locked"
    },
    {
      "id": "D2",
      "topic": "桥梁方程",
      "decision": "招商不及预期改为按完成率比例缩放三大集群路径：100%/80%/60%/40% → 200/160/120/80 亿（drop_vec 0/40/80/120）。",
      "status": "locked"
    },
    {
      "id": "D3",
      "topic": "通道独立性",
      "decision": "外需走弱改打三大集群（电子信息/新能源/先进制造，外需敞口载体），额度维持未标定先验 30/70/120；融深变慢独享融深融湾（15/30/45），消除 export 与 shen 的死区碰撞；invest/export/dragon 共用三大集群通道并在界面注明；龙头扩产落空保留 2 档（1 档即满档）；无压力作用于 AI 机器人路径（在 boundary_note 明示）。",
      "status": "locked"
    }
  ],
  "base_status": {
    "value": 632.7,
    "unit": "亿元",
    "status": "observed_anchor",
    "source": "model.js 注释：2025 年惠城高新区实测产值"
  },
  "target_status": {
    "value": 1500,
    "unit": "亿元",
    "status": "policy_target",
    "source": "model.js 注释：2030 官方公开目标 1500 亿元；模型仅作参考刻度，非硬约束"
  },
  "noise_status": {
    "value": 0.08,
    "status": "prior_unverified",
    "source": "model.js 初始设定"
  },
  "boundary_note": "压力损失量是按设定算出的反事实假设，非实测；六压未覆盖 AI 机器人路径；成本、见效时间、折现率未纳入模型。"
};
