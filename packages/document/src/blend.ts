export const blendModes={
 'pass-through':'穿透',normal:'正常',darken:'变暗',multiply:'正片叠底','color-burn':'颜色加深',lighten:'变亮',screen:'滤色','color-dodge':'颜色减淡',overlay:'叠加','soft-light':'柔光','hard-light':'强光',difference:'差值',exclusion:'排除',hue:'色相',saturation:'饱和度',color:'颜色',luminosity:'明度',
} as const;
export type BlendMode=keyof typeof blendModes;
